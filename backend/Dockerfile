# syntax=docker/dockerfile:1
# CampusMate FastAPI 后端镜像

FROM rust:1.100.0-slim-trixie AS native
WORKDIR /build
COPY rust/utils-rs/Cargo.toml rust/utils-rs/Cargo.lock rust/utils-rs/build.rs ./utils-rs/
COPY rust/utils-rs/src/ ./utils-rs/src/
COPY rust/retrieval-rs/Cargo.toml rust/retrieval-rs/Cargo.lock ./retrieval-rs/
COPY rust/retrieval-rs/src/ ./retrieval-rs/src/
COPY rust/asr-rs/Cargo.toml rust/asr-rs/Cargo.lock rust/asr-rs/build.rs ./asr-rs/
COPY rust/asr-rs/src/ ./asr-rs/src/
RUN for crate in utils-rs retrieval-rs asr-rs; do \
        CARGO_TARGET_DIR=/build/target PYO3_BUILD_EXTENSION_MODULE=1 PYO3_NO_PYTHON=1 \
        cargo build --locked --release --manifest-path "$crate/Cargo.toml" || exit 1; \
    done

FROM python:3.13-slim-trixie AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    RUST_ANYTHING_MODE=new

WORKDIR /app

# 先装依赖，利用 Docker 层缓存：只改业务代码时不会重装依赖。
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# 再拷业务代码（.env / .venv / 本地 SQLite 由 .dockerignore 排除）。
COPY . .
COPY --from=native /build/target/release/lib_text_native.so app/utils/_text_native.abi3.so
COPY --from=native /build/target/release/lib_retrieval_native.so app/utils/_retrieval_native.abi3.so
COPY --from=native /build/target/release/lib_asr_native.so app/utils/_asr_native.abi3.so
RUN python -m pytest -q -p no:cacheprovider \
    tests/test_text_utils.py \
    tests/test_retrieval_native_parity.py \
    tests/test_asr_native_parity.py \
    tests/test_document_chunking_native.py

# 发布资源保存在卷外；已存在的数据卷不会自动获得镜像中新加的文件。
# 仅移动 .dockerignore 明确放行的三类资源，绝不打包本地运行期数据。
RUN mkdir -p /opt/campusmate-release-data \
    && mv /app/data/universities.json /app/data/edu_system_candidates.json \
        /app/data/banner_images /opt/campusmate-release-data/

# 运行期数据（SQLite、上传、缓存、知识库）落在挂载卷里。
VOLUME ["/app/data"]

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=5 \
    CMD ["python", "-c", "from http.client import HTTPConnection; conn = HTTPConnection('127.0.0.1', 8000, timeout=4); conn.request('GET', '/api/v1/health'); raise SystemExit(conn.getresponse().status != 200)"]

ENTRYPOINT ["python", "/app/docker_entrypoint.py"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
