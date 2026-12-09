// Pipeline de Kahvi. Se usa en DOS jobs de Jenkins (tipo Pipeline desde SCM), uno por ambiente:
//   kahvi-test : rama test  -> pruebas unitarias + integración, despliega https://DOMINIO/kahvi-test/
//   kahvi-prod : rama prod  -> pruebas unitarias, despliega https://DOMINIO/kahvi/
// Flujo de ramas: develop --PR--> test --PR--> prod.
//
// Credentials de Jenkins (ninguna clave vive en el repositorio):
//   kahvi-env-test / kahvi-env-prod : Secret file con las variables del ambiente (ver .env.test.example)
pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 25, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '10'))
  }

  triggers {
    githubPush() // webhook de GitHub: http://IP_EC2:8080/github-webhook/
    pollSCM('H/5 * * * *') // respaldo si el repo no tiene webhook: revisa la rama cada 5 minutos
  }

  environment {
    // El ambiente sale de la rama (multibranch) o, en un job normal, del nombre del job: kahvi-test o kahvi-prod.
    AMBIENTE = "${env.BRANCH_NAME ?: (env.JOB_NAME.endsWith('-prod') ? 'prod' : (env.JOB_NAME.endsWith('-test') ? 'test' : ''))}"
    IMG_TEST = "kahvi-backend-test:${env.BUILD_NUMBER}"
  }

  stages {
    stage('Validar ambiente') {
      steps {
        script {
          if (!(env.AMBIENTE in ['test', 'prod'])) {
            error "Este pipeline solo despliega test y prod (nombra el job kahvi-test o kahvi-prod; actual: '${env.AMBIENTE}')"
          }
        }
      }
    }

    stage('Pruebas unitarias backend') {
      steps {
        sh 'docker build --target test -t "$IMG_TEST" ./backend'
        sh 'docker run --rm --memory 256m "$IMG_TEST"'
      }
    }

    stage('Pruebas frontend') {
      // El Dockerfile del frontend corre "npm test" antes de compilar; si falla, falla el build.
      steps { sh 'docker build --build-arg VITE_BASE=/ -t kahvi-frontend-check ./frontend' }
    }

    stage('Pruebas de integración (Postgres efímero)') {
      when { expression { env.AMBIENTE == 'test' } }
      steps {
        // Postgres desechable: las pruebas vacían tablas, nunca deben tocar la base del ambiente.
        sh '''
          set -e
          NAME="kahvi-it-$BUILD_NUMBER"
          cleanup() { docker rm -f "$NAME-db" >/dev/null 2>&1 || true; docker network rm "$NAME" >/dev/null 2>&1 || true; }
          trap cleanup EXIT
          docker network create "$NAME" >/dev/null
          docker run -d --name "$NAME-db" --network "$NAME" --memory 256m \
            -e POSTGRES_PASSWORD=it -e POSTGRES_DB=it postgres:16-alpine >/dev/null
          i=0
          until docker exec "$NAME-db" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1; do
            i=$((i + 1)); [ "$i" -gt 30 ] && { echo "Postgres efímero no responde"; exit 1; }
            sleep 2
          done
          docker run --rm --memory 256m --network "$NAME" \
            -e TEST_DATABASE_URL="postgres://postgres:it@$NAME-db:5432/it" "$IMG_TEST"
        '''
      }
    }

    stage('Preparar red y base de datos') {
      steps {
        withCredentials([file(credentialsId: "kahvi-env-${env.AMBIENTE}", variable: 'ENV_FILE')]) {
          // Comillas simples: el shell lee las variables, así Groovy nunca imprime secretos.
          sh '''
            set -a; . "$ENV_FILE"; set +a
            [ "$STAGE" = "$AMBIENTE" ] || { echo "STAGE del Secret file ($STAGE) no coincide con el job ($AMBIENTE)"; exit 1; }
            sh scripts/preparar-red-y-bd.sh
          '''
        }
      }
    }

    stage('Desplegar') {
      steps {
        withCredentials([file(credentialsId: "kahvi-env-${env.AMBIENTE}", variable: 'ENV_FILE')]) {
          sh '''
            docker compose -p kahvi-$AMBIENTE --env-file "$ENV_FILE" build
            docker compose -p kahvi-$AMBIENTE --env-file "$ENV_FILE" up -d --remove-orphans --wait --wait-timeout 120
          '''
        }
      }
    }

    stage('Smoke test por el proxy') {
      steps {
        withCredentials([file(credentialsId: "kahvi-env-${env.AMBIENTE}", variable: 'ENV_FILE')]) {
          // Entra por edge-proxy (HTTPS en el host), igual que un usuario. -k: el certificado es del dominio, no de 127.0.0.1.
          sh '''
            set -a; . "$ENV_FILE"; set +a
            curl -skf --retry 5 --retry-delay 3 --retry-all-errors -o /dev/null "https://127.0.0.1${PUBLIC_BASE}" \
            && curl -skf --retry 5 --retry-delay 3 --retry-all-errors "https://127.0.0.1${PUBLIC_API}/health" | grep -q '"ok":true' \
            || { echo "Falló el smoke test. ¿Existe ~/infra/proxy/apps/kahvi.conf?"; docker logs --tail 80 kahvi-$AMBIENTE-back; exit 1; }
          '''
        }
      }
    }
  }

  post {
    always {
      sh 'docker image rm -f "$IMG_TEST" kahvi-frontend-check >/dev/null 2>&1 || true'
      sh 'docker image prune -f >/dev/null 2>&1 || true'
    }
    success { echo "Pipeline correcto en ${env.AMBIENTE}" }
    failure { echo "Pipeline fallido en ${env.AMBIENTE}" }
  }
}
