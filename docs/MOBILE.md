# মোবাইল অ্যাপ

একই পাতার কোড, Capacitor 9 দিয়ে মোড়ানো। `apps/mobile/android` ও `apps/mobile/ios`।

## পরীক্ষার APK
GitHub → Actions → **android** → শেষ সবুজ run → Artifacts → `karkhana-test-apk`। GitHub-এ login থাকতে হবে। ফোনে "unknown app" বসানোর অনুমতি দিয়ে খুলুন। প্রথমবার সার্ভারের ঠিকানা চাইবে, যেমন `https://karkhana.geckox.net`।

ঠিকানা আগে থেকে বসিয়ে বানাতে: Actions → android → **Run workflow** → ঠিকানা লিখুন।

## গ্রাহকের APK, Play Store ছাড়া
Actions → **android-release** → Run workflow। আগে repository secret-এ চাবি লাগে: `KEYSTORE_B64` (`base64 -w0 karkhana.jks`), `KEYSTORE_PASSWORD`, `KEY_ALIAS`। Artifact `karkhana-release`-এ APK, AAB ও SHA-256 থাকে।
APK-টি GeckoX অ্যাডমিনে পণ্যের **Releases** পাতায় তুলে প্রকাশ করুন, আর সার্ভারের `.env`-এ `APP_DOWNLOAD_URL=https://geckox.net/downloads/geckox-karkhana/android`। যাঁর প্যাকেজে অ্যাপ আছে তিনি সফটওয়্যারে লিংক পান, `আপনার-domain/app` ঠিকানাও চলে। Play Store-এ উঠলে শুধু এই ঠিকানাটি বদলাবেন।

## Play Store-এর build
নিজের কম্পিউটারে লাগবে Node 24, JDK 21 ও Android SDK 37।
```
keytool -genkeypair -v -keystore karkhana.jks -alias karkhana -keyalg RSA -keysize 4096 -validity 10000
cd apps/mobile
RELEASE=1 API_URL=https://আপনার-domain pnpm build:web && pnpm exec cap sync android
cd android
KEYSTORE_FILE=/নিরাপদ/karkhana.jks KEYSTORE_PASSWORD=… KEY_ALIAS=karkhana KEY_PASSWORD=… APP_BUILD=1 ./gradlew bundleRelease
```
ফাইল: `app/build/outputs/bundle/release/app-release.aab`। প্রতিবার `APP_BUILD` এক করে বাড়ান। **keystore হারালে অ্যাপ আর update করা কঠিন**, তাই দুই জায়গায় রাখুন।

`app.karkhana.mojuri` নামটি প্রথম প্রকাশের পর আর বদলানো যায় না। বদলাতে চাইলে এখনই।

Push চাইলে Firebase থেকে `google-services.json` এনে `android/app/`-এ রাখুন । না রাখলে অ্যাপ push-এর কথা বলে না।

## iPhone
Mac, Xcode ও Apple Developer account (বছরে ফি) লাগবে:
```
cd apps/mobile && API_URL=https://আপনার-domain pnpm build:web && pnpm exec cap sync ios && pnpm exec cap open ios
```
Xcode-এ Team বসিয়ে Archive। **এই প্রজেক্ট এখনো Mac-এ বানিয়ে দেখা হয়নি।** iPhone সাধারণ Bluetooth (SPP) প্রিন্টারে ছাপতে দেয় না, তাই সেখানে স্লিপ PDF হিসেবে যায়।

## পুরোনো অ্যাপ
পুরোনো version কমপক্ষে ৬ মাস চলবে। তাই API-তে ঘর যোগ করা যায়, কিন্তু অ্যাপ পড়ে এমন ঘর বাদ বা অর্থ বদলানো যায় না; নতুন অর্থ মানে নতুন ঘর। কোন version কতটি ফোনে, `Device.appVersion`-এ থাকে।

Store-এর লেখা ও উত্তর: [STORE.md](STORE.md)।
