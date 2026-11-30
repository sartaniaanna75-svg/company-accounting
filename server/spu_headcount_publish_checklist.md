# СПУ численность — чеклист безопасной публикации (этап 1)

Не выполнять на проде без согласования собственника.

## Timeweb App Platform (действующий канал)

Планировщик внутри контейнера: `wt_entrypoint.sh` → `wt_spu_headcount_scheduler.py` → `wt_spu_headcount_finalize_job.py --apply`.  
Слоты: Чт 11:00 / Чт 15:00 / Пт 11:00 Europe/Moscow. Catch-up после рестарта по due-слотам (state в `/tmp`).  
Отключение: `WT_SPU_HEADCOUNT_SCHEDULER=0`. Systemd timer на App Platform **не** включать.

После выката кода:

1. `pg_dump` рабочей БД (до выката).
2. Деплой образа с ENTRYPOINT (gunicorn без изменений в CMD).
3. Сразу в Консоли — restore только согласованной недели:  
   `python wt_spu_headcount_finalize_job.py --apply --week-end 2026-11-25`
4. Проверка план-факта (frozen).
5. В логах контейнера: `wt_entrypoint: spu headcount scheduler started` / `spu_headcount_scheduler:`.

## Перед активацией timer (Ubuntu, не App Platform)

Часовой пояс в `OnCalendar` — **суффикс** (systemd.time / ArchWiki):

```bash
systemd-analyze calendar 'Thu *-*-* 11:00:00 Europe/Moscow'
systemd-analyze calendar 'Thu *-*-* 15:00:00 Europe/Moscow'
systemd-analyze calendar 'Fri *-*-* 11:00:00 Europe/Moscow'
```

Ожидается Normalized form с `Europe/Moscow` и корректный Next elapse (четверг/пятница 11:00 или 15:00 МСК).

## Последовательность

1. **Копия / staging** снимка `app_state` (не рабочая БД вслепую).
2. **Dry-run / preview** недели 19–25.11.2026:
   ```bash
   python wt_spu_headcount_finalize_job.py --payload copy.json --preview-week 2026-11-19
   ```
3. **Согласование** цифр (компания / территория / магазин / детализация) собственником.
4. **Защита facts:** на копии admin PUT без / с пустым / с устаревшим `spuHeadcountFacts` — серверный root цел.
5. **Резервная копия** рабочей БД (`pg_dump`) перед выкатом.
6. **Публикация кода** при **выключенном** timer:
   ```bash
   sudo systemctl disable --now worktime-spu-headcount-finalize.timer || true
   # deploy code
   sudo systemctl daemon-reload
   ```
7. **Сразу после выката** — восстановление **только** согласованной недели (среда 2026-11-25):
   ```bash
   python wt_spu_headcount_finalize_job.py --apply --week-end 2026-11-25
   ```
   Не запускать job без `--week-end` для массового прогона истории.
8. **План-факт:** закрытая неделя показывает frozen (не «не зафиксировано»).
9. **Проверка расписания** (`systemd-analyze` + `systemctl list-timers`).
10. **Включение timer:**
    ```bash
    sudo systemctl enable --now worktime-spu-headcount-finalize.timer
    journalctl -u worktime-spu-headcount-finalize.service -n 50
    ```

## Важно про исчезновение цифр

После публикации закрытая неделя **без** записи в `spuHeadcountFacts` даёт пустой факт («не зафиксировано»), а не live-пересчёт. Поэтому шаг 7 (restore 19–25.11) обязателен в том же окне, что и выкат кода. Недели **до** 19.11.2026 не восстанавливать и не пересчитывать автоматически.

## Job по умолчанию

Без `--week-end` обрабатывается только `spu_headcount_default_auto_week_end()` — одна последняя eligible среда. Резервные Thu 15:00 / Fri 11:00 — тот же oneshot; `final`/`corrected` не перезаписываются.
