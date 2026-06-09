pipeline {
    agent any

    environment {
        DOCKER_REGISTRY = 'your-registry.azurecr.io'
        DOCKER_CREDENTIALS_ID = 'docker-registry-credentials'
        KUBECONFIG_CREDENTIALS_ID = 'kubeconfig'
        IMAGE_NAME = "${DOCKER_REGISTRY}/auth-email"
        K8S_NAMESPACE = 'choosemood'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install Dependencies') {
            steps {
                sh 'npm ci'
            }
        }

        stage('Lint') {
            steps {
                sh 'npx eslint src/ server.js || true'
            }
        }

        stage('Test') {
            steps {
                sh 'npm test'
            }
        }

        stage('Build Docker Image') {
            steps {
                sh """
                    docker build \
                        -t ${IMAGE_NAME}:${BUILD_NUMBER} \
                        -t ${IMAGE_NAME}:latest \
                        .
                """
            }
        }

        stage('Push Docker Image') {
            steps {
                script {
                    docker.withRegistry("https://${DOCKER_REGISTRY}", DOCKER_CREDENTIALS_ID) {
                        docker.image("${IMAGE_NAME}:${BUILD_NUMBER}").push()
                        docker.image("${IMAGE_NAME}:latest").push()
                    }
                }
            }
        }

        stage('Deploy to Kubernetes') {
            steps {
                script {
                    withKubeConfig([credentialsId: KUBECONFIG_CREDENTIALS_ID]) {
                        sh """
                            # Update image tag in deployment
                            sed -i 's|image: .*/auth-email:.*|image: ${IMAGE_NAME}:${BUILD_NUMBER}|g' k8s/deployment.yaml

                            # Apply manifests
                            kubectl apply -f k8s/ -n ${K8S_NAMESPACE}

                            # Verify rollout
                            kubectl rollout status deployment/auth-email -n ${K8S_NAMESPACE} --timeout=180s
                        """
                    }
                }
            }
        }
    }

    post {
        success {
            echo "auth-email deployment ${BUILD_NUMBER} succeeded."
            slackSend(
                color: 'good',
                message: "auth-email: Build ${BUILD_NUMBER} deployed successfully. <${BUILD_URL}|View Build>"
            )
        }
        failure {
            echo "auth-email deployment ${BUILD_NUMBER} failed."
            slackSend(
                color: 'danger',
                message: "auth-email: Build ${BUILD_NUMBER} failed. <${BUILD_URL}|View Build>"
            )
        }
        always {
            cleanWs()
        }
    }
}
