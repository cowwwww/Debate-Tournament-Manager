FROM alpine:3.22
ARG PB_VERSION=0.22.0
ARG TARGETARCH=amd64
RUN apk add --no-cache ca-certificates unzip wget python3 py3-pip espeak-ng \
    && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" -O /tmp/pocketbase.zip \
    && unzip /tmp/pocketbase.zip pocketbase -d /app \
    && rm /tmp/pocketbase.zip
COPY pb_hooks /app/pb_hooks
COPY pb_migrations /app/pb_migrations
COPY start.sh /app/start.sh
COPY scripts /scripts
RUN python3 -m venv /opt/speech \
    && /opt/speech/bin/pip install --no-cache-dir -r /scripts/speech-requirements.txt
ENV PATH="/opt/speech/bin:$PATH"
COPY seed /seed
WORKDIR /app
EXPOSE 8080
CMD ["sh", "/app/start.sh"]
