HOST ?=
PUBLIC_HOST ?= $(shell ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)
NETWORK_HOST ?= $(or $(HOST),$(PUBLIC_HOST))
MOCK ?= 0
SONG ?=
PROJECT ?=
SECONDS ?= 90
WISH ?=
API_PORT = $(if $(filter 1,$(MOCK)),7300,3000)
DEV_API_URL ?= https://api.remember-app.fun
BUILD ?= dev

.DEFAULT_GOAL := start

.PHONY: api api-local montage start start-local start-mock start-mock-local start-mobile start-mobile-local start-mobile-dev-stend start-mobile-test start-mobile-prod db-fresh db-seed-essentials analyze-song analyze-songs generate-song

# Телефон ходит по локальной сети, поэтому без сетевого адреса мобилку по сети не поднимаем.
require-host:
	@test -n "$(NETWORK_HOST)" || { echo "no local network address (en0/en1); run with HOST=<ip>"; exit 1; }

# По умолчанию API отдаёт ссылки на медиа по сетевому адресу — для телефона.
api:
	@if [ "$(MOCK)" = "1" ]; then \
		docker compose up -d --build mock-api; \
	else \
		test -n "$(NETWORK_HOST)" || { echo "no local network address (en0/en1); run with HOST=<ip>"; exit 1; }; \
		S3_PUBLIC_ENDPOINT=http://$(NETWORK_HOST):9000 docker compose up -d --build api; \
	fi

# API под симулятор на этом же Mac: ссылки на медиа — на localhost.
api-local:
	@if [ "$(MOCK)" = "1" ]; then \
		docker compose up -d --build mock-api; \
	else \
		docker compose up -d --build api; \
	fi

montage:
	@if [ "$(MOCK)" = "1" ]; then \
		OPENROUTER_ENDPOINT=http://mock-ai:8080/v1/chat/completions docker compose up -d --build mock-ai montage; \
	else \
		docker compose up -d --build montage; \
	fi

# По умолчанию — под телефон в локальной сети.
start: api montage

# Под локальный симулятор.
start-local: api-local montage

start-mock: MOCK=1
start-mock: start

start-mock-local: MOCK=1
start-mock-local: start-local

# По умолчанию — под телефон в локальной сети.
start-mobile: require-host
	cd projects/mobile && EXPO_PUBLIC_API_URL=http://$(NETWORK_HOST):$(API_PORT) \
		EXPO_PUBLIC_API_SERVER_OVERRIDE=$(NETWORK_HOST) \
		npx expo start --dev-client --lan

# Под локальный симулятор.
start-mobile-local:
	cd projects/mobile && EXPO_PUBLIC_API_URL=http://localhost:$(API_PORT) \
		npx expo start --dev-client --ios

# Только Expo для телефона: API уже развёрнут в дев-контуре, локальный стенд не поднимаем.
# BUILD=dev — экран разработки и __DEV__, BUILD=prod — продовский бандл без них.
start-mobile-dev-stend:
	@case "$(BUILD)" in dev|prod) ;; *) echo "usage: make start-mobile-dev-stend BUILD=dev|prod"; exit 1;; esac; \
	cd projects/mobile && EXPO_PUBLIC_API_URL=$(DEV_API_URL) \
		npx expo start --dev-client --lan $(if $(filter prod,$(BUILD)),--no-dev --minify)

# Только Expo под телефон против тестового контура.
start-mobile-test:
	cd projects/mobile && EXPO_PUBLIC_API_URL=https://test-api.remember-app.fun \
		npx expo start --dev-client --lan --no-dev --minify

# Только Expo под телефон против продового контура.
start-mobile-prod:
	cd projects/mobile && EXPO_PUBLIC_API_URL=https://api.remember-app.fun \
		npx expo start --dev-client --lan --no-dev --minify

db-fresh:
	docker exec postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" -c "drop schema public cascade; create schema public;"'
	docker compose run --rm --build deploy-worker node scripts/cicd/migrations/index.ts

db-seed-essentials:
	docker compose run --rm --build deploy-worker node scripts/cicd/seeds/index.ts

analyze-song:
	@test -n "$(SONG)" || { echo "usage: make analyze-song SONG=<song-id>"; exit 1; }
	docker compose run --rm --build deploy-worker node scripts/dev/analyze-song.ts "$(SONG)"

analyze-songs:
	docker compose run --rm --build deploy-worker node scripts/dev/analyze-song.ts --all

generate-song:
	@test -n "$(PROJECT)" || { echo "usage: make generate-song PROJECT=<project-id> [SECONDS=90] [WISH=\"...\"]"; exit 1; }
	docker compose run --rm --build -e S3_PUBLIC_ENDPOINT=http://localhost:9000 \
		deploy-worker node scripts/dev/generate-song.ts "$(PROJECT)" "$(SECONDS)" "$(WISH)"
