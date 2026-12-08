.PHONY: up down logs ps migrate test test-be test-fe lint

up:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

ps:
	docker compose ps

migrate:
	docker compose exec backend alembic upgrade head

test: test-be test-fe

test-be:
	cd backend && if [ -x .venv/bin/pytest ]; then .venv/bin/pytest -v; else pytest -v; fi

test-fe:
	cd frontend && npm test

lint:
	cd backend && if [ -x .venv/bin/ruff ]; then .venv/bin/ruff check app tests; else ruff check app tests; fi
	cd frontend && npm run typecheck
