# Збірка Android-додатку «Таблетки» (.apk)

Проєкт уже налаштований на **Capacitor + `@capacitor/local-notifications`** із нативними офлайн-сповіщеннями Android (`AlarmManager`, `allowWhileIdle`, звук, вібрація та кнопки «Прийнято» / «Через 10 хв» навіть коли додаток повністю закритий і без інтернету).

## Спосіб 1 (найпростіший, без Android Studio) — через GitHub Actions

1. Збережіть проєкт на **GitHub** (через кнопку **Save to GitHub** або завантажте архів у свій репозиторій).
2. Відкрийте вкладку **Actions** у репозиторії на GitHub → оберіть workflow **Build Android APK** → натисніть **Run workflow** (або він запуститься автоматично після push).
3. Через 2–3 хвилини внизу сторінки збірки в розділі **Artifacts** завантажте **`tabletky-android-apk`**, розпакуйте та встановіть `app-debug.apk` на Android-смартфон.

## Спосіб 2 — локально через Android Studio

1. Встановіть [Node.js 22](https://nodejs.org/) та [Android Studio](https://developer.android.com/studio).
2. У папці проєкту виконайте:
   ```bash
   npm install
   npm run android:sync
   npm run android:open
   ```
3. В Android Studio дочекайтеся синхронізації Gradle та натисніть **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Готовий файл з'явиться за шляхом:
   `android/app/build/outputs/apk/debug/app-debug.apk`

## Після встановлення на телефон

1. Відкрийте **«Таблетки»** → перейдіть у вкладку **«Сповіщення»** → натисніть **«Дозволити сповіщення на телефон»**.
2. Для максимальної надійності на Xiaomi / Samsung / Huawei у налаштуваннях Android для додатку **«Таблетки»** вимкніть обмеження фонової батареї (**Батарея → Без обмежень**).
