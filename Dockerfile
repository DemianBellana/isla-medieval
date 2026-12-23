FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server server
COPY shared shared
COPY public public
ENV PORT=3000
EXPOSE 3000
VOLUME /app/data
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
