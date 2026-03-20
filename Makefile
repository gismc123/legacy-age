SHELL := /bin/bash
.PHONY: up down destroy dev logs migrate seed lint test build

up: ## Start all services and build images (preserves data volumes)
	docker compose up -d --build
	@echo "Waiting up to 60 s for all services to become healthy..."
	@i=0; \
	while [[ $$i -lt 30 ]]; do \
		ids=$$(docker compose ps -q); \
		total=$$(echo "$$ids" | grep -c .); \
		healthy=$$(docker inspect $$ids --format '{{.State.Health.Status}}' 2>/dev/null | grep -xc 'healthy' || true); \
		[[ "$$healthy" -eq "$$total" ]] && break; \
		sleep 2; i=$$((i + 1)); \
	done; \
	ids=$$(docker compose ps -q); \
	total=$$(echo "$$ids" | grep -c .); \
	healthy=$$(docker inspect $$ids --format '{{.State.Health.Status}}' 2>/dev/null | grep -xc 'healthy' || true); \
	if [[ "$$healthy" -ne "$$total" ]]; then \
		echo "ERROR: Services failed to become healthy within 60 s"; \
		docker compose ps; \
		exit 1; \
	fi
	@docker compose ps

down: ## Stop all services (data volumes are preserved — use 'make destroy' to delete data)
	docker compose down
	@echo "Services stopped. Data volumes preserved. Use 'make destroy' to delete data."

destroy: ## DESTROY all data volumes (irreversible — prompts for confirmation)
	@printf "This will DESTROY all database data. Type YES to confirm: " && read ans && [[ "$$ans" == "YES" ]] || (echo "Aborted."; exit 1)
	docker compose down -v
	@echo "All volumes deleted."

dev: ## Start API with hot-reload (Postgres and Redis must already be running via 'make up')
	@echo "Starting NestJS API with hot-reload..."
	@echo "Note: run 'npx husky install' after first npm install to activate pre-commit hooks."
	npm run start:dev

logs: ## Follow logs for all services, or a single service: make logs SERVICE=api
	docker compose logs -f $(SERVICE)

migrate:
	@echo "not yet implemented — will run TypeORM migrations (Phase 02)"

seed:
	@echo "not yet implemented — will run world seed script (Phase 02)"

lint: ## Run ESLint on all .ts files in src/ (exit 0 = clean)
	npx eslint src/ --ext .ts --max-warnings 0

test: ## Run Jest with coverage (exit 0 = all tests pass)
	npx jest --coverage --passWithNoTests

build: ## Compile TypeScript to dist/ via nest build
	npm run build
