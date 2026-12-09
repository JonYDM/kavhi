// Pipeline de Kahvi Lite. Se usa desde dos jobs de Jenkins, uno por entorno:
//   - kahvi-test: rama `test`  -> pruebas unitarias + integraciÃ³n, despliega el entorno test
//   - kahvi-prod: rama `prod`  -> pruebas unitarias, despliega el entorno prod
// En `develop` solo corre las pruebas unitarias (sin desplegar).
// Los secretos viven en Jenkins Credentials (nunca en el repo):
//   kahvi-<test|prod>-db-password, kahvi-<test|prod>-jwt-secret, kahvi-<test|prod>-seed-pin  (Secret text)

pipeline {
  agent any

  options {
    disableConcurrentBuilds()          // un solo build a la vez: la instancia tiene 2 GB
    timeout(time: 20, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '5'))
  }

  environment {
    IMG_TEST_BACKEND = "kahvi-backend-test:${env.BUILD_NUMBER}"
  }

  stages {
    stage('Pruebas unitarias (backend)') {
      steps {
        sh 'docker build --target test -t "$IMG_TEST_BACKEND" backend'
        sh 'docker run --rm --memory 256m "$IMG_TEST_BACKEND"'
      }
    }

    stage('Pruebas de integraciÃ³n (backend + Postgres)') {
      when { branch 'test' }
      steps {
        sh '''
          set -e
          NAME="kahvi-it-${BUILD_NUMBER}"
          docker network create "$NAME" >/dev/null
          cleanup() { docker rm -f "$NAME-db" >/dev/null 2>&1 || true; docker network rm "$NAME" >/dev/null 2>&1 || true; }
          trap cleanup EXIT
          # Postgres efÃ­mero: no se toca la base del entorno desplegado.
          docker run -d --name "$NAME-db" --network "$NAME" --memory 256m \
            -e POSTGRES_PASSWORD=it -e POSTGRES_DB=it postgres:16-alpine >/dev/null
          for i in $(seq 1 30); do
            docker exec "$NAME-db" pg_isready -U postgres >/dev/null 2>&1 && break
            sleep 1
          done
          docker run --rm --memory 256m --network "$NAME" \
            -e TEST_DATABASE_URL="postgres://postgres:it@$NAME-db:5432/it" "$IMG_TEST_BACKEND"
        '''
      }
    }

    stage('Pruebas unitarias (frontend)') {
      // Las pruebas del frontend corren durante `docker build` (ver frontend/Dockerfile).
      steps { sh 'docker build --build-arg VITE_BASE=/ -t kahvi-frontend-check frontend' }
    }

    stage('Desplegar') {
      when { anyOf { branch 'test'; branch 'prod' } }
      steps {
        script {
          def e = env.BRANCH_NAME   // aquí solo llegan las ramas test y prod
          withCredentials([
            string(credentialsId: "kahvi-${e}-db-password", variable: 'DB_PASSWORD'),
            string(credentialsId: "kahvi-${e}-jwt-secret",  variable: 'JWT_SECRET'),
            string(credentialsId: "kahvi-${e}-seed-pin",    variable: 'SEED_PIN'),
          ]) {
            sh "docker compose -p kahvi-${e} --env-file infra/env/${e}.env up -d --build --remove-orphans --wait --wait-timeout 120"
          }
        }
      }
    }

    stage('Smoke test') {
      when { anyOf { branch 'test'; branch 'prod' } }
      steps {
        script {
          def e = env.BRANCH_NAME   // aquí solo llegan las ramas test y prod
          sh "docker exec kahvi-${e}-frontend wget -qO- http://127.0.0.1/api/health | grep -q '\"ok\":true'"
        }
      }
    }
  }

  post {
    always {
      sh 'docker image rm -f "$IMG_TEST_BACKEND" kahvi-frontend-check >/dev/null 2>&1 || true'
      sh 'docker image prune -f >/dev/null 2>&1 || true'   // libera disco y evita acumular capas
    }
  }
}
