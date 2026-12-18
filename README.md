# Orca Model Request Stats

Локальный Orca-плагин (trusted-worker + components panel): показывает в сайдбаре количество запросов по моделям — аналог OpenCode-плагина `model-request-stats`, но для агентов Orca.

## Что показывает

- Окна `5h` (скользящие 5 часов), `week` (с понедельника 00:00 UTC), `month` (с 1-го числа UTC).
- По каждой паре `provider / model`: число запросов (assistant-сообщений pi), ошибок, токенов и суммарной стоимости из usage.
- Ошибка здесь = сообщение завершилось с `stopReason=error` или `errorMessage`, а **не** HTTP-статус: у Orca-плагинов нет хука HTTP-ответов провайдера.

## Источник данных

Воркер читает сессии pi в `~/.pi/agent/sessions/<cwd>/*.jsonl` (только assistant-сообщения: provider, model, usage, stopReason). Промпты, ответы и tool-вызовы не хранятся и не логируются.

Ограничения v1:

- Работает только для pi-сессий на этой машине. OpenCode/Codex/Claude не учитываются.
- Сканируются файлы не старше 45 дней, не более 400 файлов и 32 МиБ на файл.
- Точный HTTP-статус, retries и allowance требуют отдельного pi-extension (этап 2).

## Разработка

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev load . --approve <fingerprint>
```

Плагин создан из шаблона `worker-panel`: `src/worker.ts` (trusted worker), `src/panel.tsx` (components panel), `src/protocol.ts` (контракт), `src/stats.ts` и `src/sessions.ts` (чистая логика + парсер, покрыты тестами).
