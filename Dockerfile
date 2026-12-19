FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 43127
CMD ["npm", "run", "start", "--", "-H", "0.0.0.0", "-p", "43127"]
