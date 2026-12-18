# ---------- Stage 1: Build the Spring Boot application ----------
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /build

# Cache Maven dependencies separately from application source
COPY settings.xml pom.xml ./
RUN mvn -B -ntp -s settings.xml dependency:go-offline

COPY src ./src
RUN mvn -B -ntp -s settings.xml -DskipTests package

# ---------- Stage 2: Minimal runtime image ----------
FROM eclipse-temurin:17-jre-alpine
WORKDIR /app

RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app
COPY --from=build /build/target/*.jar /app/app.jar
RUN chown -R app:app /app

USER 10001
EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
