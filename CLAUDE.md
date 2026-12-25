# Remember

## North Star
Решить проблему разрозненных фото и видео с мероприятий — собрать всё в одном месте от всех
участников, без уговоров и общих чатов, и смонтировать из этого ролик.

## Status
- **In production:** no
<!-- yes = something is live and in use: every change must be safe and backward-compatible.
     no = greenfield: speed over caution. Every layer below weighs this in all work. -->

## Description
Мобильное приложение, в котором создаются воспоминания в виде папок; приглашённые участники
загружают туда свои фото и видео со смартфона. Так формируется единое место, куда стекается весь
материал с мероприятия. Организатор в любой момент может смонтировать из него ролик с помощью
нейросетей — сам ролик и есть награда за то, что все скинули медиа.

## Правило разработки
- Обратная совместимость не делается: проект на этапе активной разработки и не в проде. При смене поведения меняем все слои подряд и удаляем старые пути, кеши и ветки, которые нужны только прежнему поведению. Не добавлять «на всякий случай» поддержку старых клиентов, старых форматов данных и старых записей.

## Sub-projects
<!-- The declared list every mycrew layer reads instead of scanning for .git. -->
- **Layout:** polyrepo with submodules
- `projects/mobile/` — мобильное приложение (Expo / React Native), iOS + Android; единственный клиент.
- `projects/api/` — бэкенд-API (TypeScript); единственная точка входа для приложения.
- `projects/montage/` — фоновый обработчик (Python): превью медиа и сборка роликов.
- `mock-services/` — локальные моки AI и API (не сабмодуль), только для разработки.

Каждый сервис — отдельный git-репозиторий, подключён сабмодулем под `projects/`; в этом (корневом)
репозитории — конфигурация деплоя и локальные compose-файлы.

## Локальный запуск
- Инфраструктура: `docker compose -f docker-compose.infra.yml up -d` — общий S3 для всех проектов.
  Postgres — отдельный стоящий контейнер, тоже общий.
- Бекенд: `make start` — настоящие API и монтаж под телефон в локальной сети; адрес определяется
  сам, `make start HOST=<ip>` — задать вручную; `make start-local` — под локальный симулятор.
- Мок-бекенд: `make start-mock` — мок-API и монтаж с мок-ИИ под телефон; `make start-mock-local` —
  под симулятор. Моки на портах с семёркой (7300, 7801), поэтому работают рядом с настоящими.
- Мобилка: `make start-mobile` — по локальной сети (по умолчанию); `make start-mobile-local` —
  на localhost; `MOCK=1` — на мок-API. Правки в node_modules (нативные к expo-image,
  expo-media-library — включая потоковое чтение ресурса фотобиблиотеки в файл, expo-video —
  потоковый показ облачного видео, и expo-sharing — отправка нескольких файлов одним системным
  листом, плюс проброс живой позиции страницы в react-native-gesture-image-viewer) лежат в
  `projects/mobile/scripts/patch-native.mjs`; чтобы нативные попадали в сборку, эти модули
  собираются из исходников (`expo.autolinking.buildFromSource` в `projects/mobile/package.json`) —
  после правок нужен `pod install` и новая нативная сборка.
- По отдельности: `make api`, `make montage`.
- Параллельность воркера монтажа задаётся `WORKER_CONCURRENCY` (по умолчанию 3).
- Отпечатки для уже загруженных кадров: `docker compose exec montage python -m src backfill` —
  считает по готовым миниатюрам, ничего не пересобирает.
- Анализ песен: `make analyze-song SONG=<id>` — одной песни; `make analyze-songs` — всех из базы.
  Ставят задачи в очередь, выполняет монтаж.
- Генерация песни: `make generate-song PROJECT=<id> SECONDS=90 WISH="..."` — ставит задачу,
  ждёт и печатает ссылку на файл. Генерирует Lyria через тот же OpenRouter, списывает
  фиксированную цену с кошелька проекта.
- Вход: настоящий API присылает код письмом, для этого нужны `SMTP_*`; без них вход отвечает 503.
  В compose они берутся из `projects/api/.env` (файл не в git).
  Мок-API писем не шлёт: код входа `123456`, код приглашения `MOCK01`.
- Сиды: `make db-seed-essentials` — системное.
- Системный пользователь и первый инвайт создаются миграцией. Код инвайта случайный,
  взять его можно из базы: `select token from invites where kind = 'app'`.

## Контуры и выкатка

- Инфраструктура и выкатка — в отдельном репозитории `../../../IE-Antropov/infra`
  (`/Users/kubik/IE-Antropov/infra`): GitOps для k3s-кластера на Hetzner, Argo CD, чарты в
  `helm/`, приложения и Image Updater в `argocd-apps/`. Два контура Remember: `test-remember`
  (namespace `test`) и `prod-remember` (namespace `prod`); у каждого свои Postgres и S3 в
  `test-backing` и `prod-backing`.
- Тестовый контур собирается из ветки `main`: пуш в `main` в `api` или `montage` запускает
  сборку образа `test-<sha>` в ghcr; тег для `test-remember` пишет Argo CD Image Updater в
  `helm/remember/.argocd-source-test-remember.yaml` в infra (пока ghcr отвечает 403 на список
  тегов, теги доводятся там руками), затем Argo CD сам синхронизирует `test-remember`.
- Продовый контур собирается из тега `v*`: тег в `api` или `montage` собирает образ `prod-<tag>`
  и обновляет `prod-remember`.
- Работа идёт в `dev`; для тестового контура `dev` сливается в `main`. Без слова владельца
  `main` и теги не трогать.
- Мобилка обновляется по воздуху через EAS Update: ручной workflow `mobile pipeline`
  (`workflow_dispatch` в `.github/workflows/pipeline.yml`). `contour=test` публикует OTA в канал
  `testflight` для `https://test-api.remember-app.fun`, `contour=prod` — в `production` для
  `https://api.remember-app.fun`. `action=ota` — обновление JS по воздуху, `action=build` — новая
  нативная сборка в TestFlight/App Store (когда меняется нативная часть), `action=metadata` —
  метаданные магазина.

## Версии

- **API:** версия — `version` в `projects/api/package.json`; её отдаёт `/health`, приложение
  показывает её с контуром из адреса API (`prod`, `test`, `local`). Поднимаем при выкатке
  изменений в `main` или тегом `v*`: патч — исправления, минор — новые возможности. На тесте и
  проде версия одна и та же; теги сборок и хеши в приложение не выводятся.
- **Мобилка:** версия — `expo.version` в `projects/mobile/app.json`. `expo.version` меняем только
  вместе с новой нативной сборкой; номер сборки вручную не трогаем — EAS (`appVersionSource:
  remote`, `autoIncrement`) увеличивает его сам на каждом `action=build`. OTA (`action=ota`)
  версию и номер сборки не меняет — это обновление JS поверх текущего нативного билда.

Технические решения по MVP — в `architecture.md`.
