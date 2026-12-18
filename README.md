# Orca Model Request Stats

Локальный Orca-плагин (trusted-worker + components panel): показывает в сайдбаре количество запросов по моделям — аналог OpenCode-плагина `model-request-stats`, но для агентов Orca. Работает только с pi (сессии pi в Orca).

## Что показывает

- Окна `5h` (скользящие 5 часов), `week` (с понедельника 00:00 UTC), `month` (с 1-го числа UTC).
- По каждой паре `provider / model`: число запросов, ошибок, токенов и суммарной стоимости из usage.
- Источник в подписи панели: `pi-extension` (точные события), `pi-sessions` (только история), `combined`, `none`.

## Источники данных

Два источника, точный имеет приоритет для своего временного диапазона:

1. **Pi-extension** (`pi-extension/`, ставится отдельно): пишет точные попытки провайдера в `~/.pi/agent/model-request-stats/events.jsonl` — реальный HTTP-статус из `after_provider_response`, usage из `message_end`. Retries считаются отдельно, как в OpenCode-плагине.
2. **Сессии pi** (`~/.pi/agent/sessions/<cwd>/*.jsonl`): история до установки extension. Сообщения внутри диапазона extension не дублируются. Здесь «ошибка» = сообщение завершилось в error, а не HTTP-статус.

Промпты, ответы и tool-вызовы нигде не хранятся.

Ограничения v1:

- Только pi на этой машине. OpenCode/Codex/Claude не учитываются.
- Сессии: файлы не старше 45 дней, не более 400 файлов и 32 МиБ на файл.
- Allowance (расход Go-лимита) не показывается: в pi из события ответа тело недоступно.

## Установка

```sh
# 1) Orca panel (из этого репозитория, нужен approve по fingerprint)
orca plugin install ramgml/orca-model-request-stats

# 2) Pi extension (точный учёт HTTP-статусов)
pi install git:github.com/ramgml/orca-model-request-stats@v0.1.0
```

Pi-extension можно также подключить вручную: `pi -e ./pi-extension/model-request-stats.ts`.

## Разработка

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev load . --approve <fingerprint>   # dev-режим из папки
```

Состав: `src/worker.ts` (trusted worker), `src/panel.tsx` (components panel), `src/protocol.ts` (контракт), `src/stats.ts` + `src/sessions.ts` + `src/events-log.ts` (логика, покрыта тестами), `pi-extension/` (pi-пакет).
