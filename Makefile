# BMS Lab. Local: `make up`. Real servers: `make deploy ENV=prod`.
.PHONY: up down reset deploy trust status logs check e2e gates gallery invite operator mail builds build-log release

up:        ## Create or start the local cluster, build images and deploy
	./scripts/local-up.sh

down:      ## Stop the local cluster; data is kept
	k3d cluster stop bmslab

reset:     ## Delete the local cluster and all its data, then bring it up again
	-k3d cluster delete bmslab
	./scripts/local-up.sh

deploy:    ## Deploy an overlay: make deploy ENV=prod
	./scripts/deploy.sh $(ENV)

trust:     ## Trust the local certificate authority (once per machine)
	./scripts/trust-local-ca.sh

status:    ## Show the platform's pods
	kubectl --context k3d-bmslab -n bmslab get pods -o wide

logs:      ## Tail a workload: make logs APP=api
	kubectl --context k3d-bmslab -n bmslab logs -f deployment/$(APP)

check:     ## Lint, typecheck and unit tests
	pnpm check

e2e:       ## End-to-end checks against the running local cluster
	pnpm e2e

gates:     ## Run the nine build gates on an app: make gates APP=examples/salon
	pnpm sync-app $(APP)
	./scripts/gates.sh $(APP)

gallery:   ## Every kit component on one page, at http://localhost:5199
	pnpm gallery

OPS = kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs

invite:    ## Create an invite code: make invite EMAIL=lerato@example.co.za BUSINESS="Lerato's Hair Studio"
	$(OPS) invite:create $(if $(EMAIL),--email "$(EMAIL)") $(if $(BUSINESS),--business "$(BUSINESS)")

builds:    ## List the build sandboxes that are running
	kubectl --context k3d-bmslab -n bmslab-sandbox get pods

build-log: ## Tail the build sandbox that is running
	kubectl --context k3d-bmslab -n bmslab-sandbox logs -f -l app=sandbox -c runner --tail=200

operator:  ## Make someone who has signed in one of the BMS Lab team: make operator EMAIL=you@example.co.za
	$(OPS) operator:add "$(EMAIL)"

release:   ## Put an app's Test version in Live without a review: make release APP=salon
	$(OPS) app:release "$(APP)"

mail:      ## Show the newest email the platform sent to an address: make mail TO=lerato@example.co.za
	$(OPS) mail:last "$(TO)"
