# Этап 1: Сборка (Builder)
FROM node:22.18.0-alpine AS builder

WORKDIR /app

# Копируем файлы конфигурации пакетов
COPY package*.json ./

# Устанавливаем все зависимости (включая dev, чтобы работал nest build)
RUN npm ci

# Копируем весь исходный код
COPY . .

# Собираем проект (компилируем TypeScript в JavaScript в папку dist)
RUN npm run build

# Этап 2: Продакшен (Runner)
FROM node:22.18.0-alpine AS production

WORKDIR /app

# Настраиваем переменную окружения для продакшена
ENV NODE_ENV=production

# Копируем конфигурационные файлы
COPY package*.json ./

# Устанавливаем только продакшен-зависимости (без devDependencies)
RUN npm ci --omit=dev

# Копируем скомпилированный код из первого этапа
COPY --from=builder /app/dist ./dist

# Открываем порт, который указан в вашем main.ts
EXPOSE 3011

# Запускаем приложение
CMD ["npm", "run", "start:prod"]