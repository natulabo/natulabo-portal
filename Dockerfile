# NatuLabo Portal — どのホスティングでも動く標準的なNodeイメージ。
# Railway / Render / Fly.io / Cloud Run いずれもこのままビルドできる。

FROM node:22-slim AS build
WORKDIR /app

# Corepackの短い取得タイムアウトを避け、npmのリトライ設定でpnpmを用意する
RUN npm install --global pnpm@10.4.1 \
    --fetch-retries=5 \
    --fetch-retry-factor=2 \
    --fetch-retry-mintimeout=2000 \
    --fetch-retry-maxtimeout=120000

# 依存だけ先に入れてレイヤーキャッシュを効かせる
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm run build && pnpm prune --prod

# ── 実行用の軽量イメージ ──
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/node_modules ./node_modules

# ホスティング側が割り当てるポートを尊重する（未指定なら3000）
ENV PORT=3000
EXPOSE 3000

CMD ["node", "dist/index.js"]
