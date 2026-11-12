# BMS Lab. Local: `make up`. Real servers: `make deploy ENV=prod`.
.PHONY: up down reset deploy servers setup images lock secrets trust status logs check e2e gates gallery invite operator mail builds build-log release drill uptime

# The age key that opens the prod secrets. SOPS's own default on macOS is ~/Library/Application Support.
export SOPS_AGE_KEY_FILE ?= $(HOME)/.config/sops/age/keys.txt

up:        ## Create or start the local cluster, build images and deploy
	./scripts/local-up.sh

down:      ## Stop the local cluster; data is kept
	k3d cluster stop bmslab

reset:     ## Delete the local cluster and all its data, then bring it up again
	-k3d cluster delete bmslab
	./scripts/local-up.sh

deploy:    ## Deploy an overlay: make deploy ENV=prod
	./scripts/deploy.sh $(ENV)

servers:   ## Create the real servers (AWS for the beta) and write the Ansible inventory
	./deploy/servers/aws.sh

setup:     ## Set up the servers: make setup, then make setup TUNNEL=true once make lock has run
	cd deploy/ansible && ansible-playbook site.yml -e admin_tunnel=$(if $(TUNNEL),true,false)

images:    ## Build the last commit's images on the sandbox server, through the admin tunnel, for make deploy ENV=prod
	@test -z "$$(git status --porcelain)" || { echo "Commit first: the images are built from the last commit."; exit 1; }
	cd deploy/ansible && ansible-playbook images.yml -e admin_tunnel=true

lock:      ## Close SSH from outside once the admin tunnel works
	./deploy/servers/aws.sh lock

secrets:   ## Fill in the real servers' encrypted secrets, one key at a time; SET=NAME to change one
	./scripts/prod-secrets.sh $(SET)

drill:     ## Restore the newest database backup into a throwaway Postgres and compare: make drill ENV=prod
	./scripts/restore-drill.sh $(or $(ENV),local)

uptime:    ## Put the uptime monitor on Cloudflare, or update it (after the first make deploy ENV=prod)
	./deploy/uptime/deploy.sh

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

# The platform's own commands, on the local cluster or, with ENV=prod, on the real servers
# (through the admin tunnel).
OPS = kubectl $(if $(filter prod,$(ENV)),--kubeconfig $(or $(KUBECONFIG),$(HOME)/.kube/bmslab-prod.yaml) --context bmslab-prod,--context k3d-bmslab) \
	-n bmslab exec deployment/api -- node api/ops.cjs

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
