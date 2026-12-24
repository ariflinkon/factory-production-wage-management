# Store-এ দেওয়ার কাগজপত্র

প্রকাশ করা হয়নি। এখানে শুধু যা জমা দিতে হবে তা তৈরি রাখা হলো। নিয়মগুলো ২৪/১২/২০২৬-এ মিলিয়ে দেখা; জমার দিন আবার দেখে নেবেন।

## দুই store-এই
| চায় | উত্তর |
|---|---|
| Privacy policy | `https://আপনার-domain/privacy` (বাংলা ও ইংরেজি, অ্যাপের ভেতর থেকেও খোলে) |
| account মোছা, অ্যাপে | আরও → তথ্য নামানো ও account মোছা |
| account মোছা, ওয়েবে | `https://আপনার-domain/privacy`, "account মুছতে চাইলে" অংশ থেকে `/data` |
| কী থেকে যায় | ৩০ দিন পর কারখানার সব তথ্য মোছে; backup-এর কপি আরও সর্বোচ্চ ৩০ দিন। শ্রমিকের তথ্য মুছলে নাম, NID, ছবি ও মোবাইল যায়, মজুরির অঙ্ক থাকে |
| Category | Business |
| ছোট বিবরণ | কারখানার হাজিরা, পিসের কাজ, অগ্রিম ও মজুরির হিসাব। নেট না থাকলেও চলে। |
| দাম বা কেনার কথা | অ্যাপে নেই, link-ও নেই |

## Reviewer-এর প্রবেশ
পাবলিক ডেমো শুধু ওয়েবে (`/about`); অ্যাপে ঢুকতে account লাগে। তাই:
1. GeckoX-এ ইমেইল ও password দিয়ে একটি account বানান (Google বা Facebook নয়, দুই ধাপের login বন্ধ রাখুন)।
2. ওই account দিয়ে ট্রায়াল নিয়ে একবার ঢুকুন, সেটআপ শেষ করুন।
3. সুপার অ্যাডমিন → কারখানা → "প্যাকেজ হাতে দিন" → মোবাইল + ক্লাউড, ৩৬৫ দিন, কারণ "store review"।
4. জমার ফর্মে ইমেইল, password ও এই লেখা দিন:

> Open the app, choose "মালিক: GeckoX account দিয়ে ঢুকুন" (Owner: sign in with GeckoX) and sign in with the e-mail and password above. The language button at the top switches to English. The app is a business tool; accounts belong to factories and there is nothing to buy in the app. Bluetooth is used only for a receipt printer and can be skipped.

## অনুমতি
| অনুমতি | কেন | কখন চায় |
|---|---|---|
| Camera | শ্রমিকের কার্ড, বান্ডিল ও ফোন যুক্ত করার QR; শ্রমিকের ছবি | স্ক্যান চাপলে, আগে কারণ লেখা থাকে |
| Notifications | অনুমোদন, বড় অগ্রিম, দিনের সামারি | "ফোনে জানান" চাপলে, আগে কারণ লেখা থাকে |
| Bluetooth connect | স্লিপের thermal প্রিন্টার | প্রিন্ট চাপলে |

অবস্থান, contact, মাইক বা ফাইলের অনুমতি নেই।

## Google Play: Data safety
| প্রশ্ন | উত্তর |
|---|---|
| তথ্য নেয়? | হ্যাঁ |
| অন্যকে দেয়? | না। AI চালু করলে সেবাদাতা (Anthropic) processor হিসেবে পায়; ডিফল্টে বন্ধ |
| পাঠানোর সময় encrypted? | হ্যাঁ (https) |
| মোছার অনুরোধ করা যায়? | হ্যাঁ, ওপরের ঠিকানা |
| Personal info | নাম, ইমেইল (মালিক), মোবাইল, NID (ঐচ্ছিক): App functionality |
| Financial info | মজুরি ও টাকা পাঠানোর নম্বর: App functionality |
| Photos | শ্রমিকের ছবি, ঐচ্ছিক: App functionality |
| App activity, Device ID, Location, Advertising | না |
| Crash logs | `SENTRY_DSN` বসালে সার্ভারের ভুলের ধরন যায়, মানুষের তথ্য নয় |

- **Target API:** Play এখন কমপক্ষে ৩৬ চায়, আমাদেরটি ৩৭। সবচেয়ে পুরোনো চলে Android 8 (API 26)।
- **টাকা:** কোনো কিছু বিক্রি না করলে paid service-এর অ্যাপও দেওয়া যায় (consumption-only)। কেনার পাতায় সরাসরি link দেওয়া যায় না, আমাদের অ্যাপে নেই।
- নতুন personal developer account-এ আগে closed test চাইতে পারে; Play Console যা দেখায় তা মানুন।

## App Store: যা ঠিক করতে হবে
- **Sign in with Apple (৪.৮):** Google বা Facebook দিয়ে login থাকলে Apple আরেকটি সমান উপায় চায়, যেখানে ইমেইল লুকানো যায়। শুধু নিজের কোম্পানির account ব্যবস্থা হলে ছাড় আছে, কিন্তু GeckoX-এর login পাতায় Google ও Facebook আছে, তাই ছাড়ের ভরসা করা ঠিক হবে না। **iPhone অ্যাপ জমার আগে GeckoX-এর login পাতায় Sign in with Apple যোগ করা নিরাপদ। এটি করা হয়নি**; Apple Developer account লাগবে।
- **টাকা (৩.১.৩):** শুধু প্রতিষ্ঠানকে সরাসরি বিক্রি করা অ্যাপ আগে কেনা জিনিস চালাতে দিতে পারে (৩.১.৩(গ))। আমাদের যুক্তি এটিই: কারখানা কেনে, কর্মচারীরা চালায়। অ্যাপে কেনার কথা নেই। তবু reviewer না মানলে in-app purchase চাইতে পারে।

সূত্র: [Play target API](https://developer.android.com/google/play/requirements/target-sdk) · [Play payments](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) · [Play account মোছা](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) · [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
