# Yandex Market Referral Parser

Парсер открывает страницу реферальных товаров Яндекс Маркета, переходит в категорию, собирает карточки товаров и сохраняет результат в `products.json`.

Что уже есть:

- сбор названия, цены, ссылки, рейтинга, отзывов, скидки и фото;
- автопрокрутка до лимита `100`, `500`, `1000` или любого другого числа;
- сортировка результата;
- генерация постов, hooks и сценариев Shorts в `posts.json`;
- заготовка автопостинга в Telegram.

## Установка

```powershell
npm install
```

По умолчанию используется установленный Google Chrome. Если нужен другой браузер, задайте `BROWSER_CHANNEL` или `BROWSER_EXECUTABLE` в `.env`.

## Быстрый запуск

```powershell
Copy-Item .env.example .env
npm run scrape:electronics
```

Если Яндекс попросит вход или проверку, пройдите ее в открывшемся окне браузера. Сессия сохранится в `.browser-profile`.

## Полезные команды

Собрать 500 товаров:

```powershell
node src/cli.js --category "Электроника" --limit 500 --output products.json
```

Собрать 1000 товаров и отсортировать по скидке:

```powershell
node src/cli.js --category "Электроника" --limit 1000 --sort discount --output products.json
```

Доступные сортировки:

- `none`
- `rating`
- `reviews`
- `discount`
- `priceAsc`
- `priceDesc`

Сгенерировать посты и hooks:

```powershell
npm run generate
```

Опубликовать в Telegram:

```powershell
npm run post:telegram
```

Для Telegram нужны `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` в `.env`.

## Запуск в один клик

В корне проекта есть `.cmd`-запуски:

- `run-setup.cmd` - подготовка проекта;
- `run-login-chrome.cmd` - открыть Chrome и сохранить вход в Яндекс;
- `run-scrape-electronics.cmd` - сбор товаров в `products.json`;
- `run-generate-posts.cmd` - генерация постов в `posts.json`;
- `run-all.cmd` - сбор товаров и генерация постов;
- `run-post-telegram.cmd` - публикация в Telegram.

Ярлыки лежат в папке `shortcuts`. Чтобы пересоздать их:

```powershell
powershell -ExecutionPolicy Bypass -File tools\create-shortcuts.ps1
```

Чтобы создать копии ярлыков на рабочем столе:

```powershell
powershell -ExecutionPolicy Bypass -File tools\create-shortcuts.ps1 -Desktop
```

## Важное

Парсер не обходит капчи, логин и антибот-защиту. Используйте его с разумной частотой и соблюдайте правила площадки и партнерской программы.
