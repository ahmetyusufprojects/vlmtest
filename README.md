# VLM Soru Laboratuvarı

Türkçe sınav sayfalarında Vision modellerini karşılaştırmak, soru kırpımlarını düzenlemek ve eşli LoRA görselleri hazırlamak için istemci taraflı bir Vite uygulaması.

## Başlatma

```sh
npm install
npm run dev
```

Üretim derlemesi için `npm run build`, kaynak lint kontrolü için `npm run lint` çalıştırın. OpenRouter API anahtarını **Ayarlar / Görsel** bölümüne girin. Anahtar bu tarayıcının `localStorage` alanında tutulur; modellerle analiz başlatıldığında görsel OpenRouter API’sine gönderilir.

## GitHub Pages

`main` dalına her push yapıldığında `.github/workflows/deploy-pages.yml` siteyi otomatik olarak derleyip GitHub Pages'e yayınlar. İlk yayınlamada GitHub deposunda **Settings → Pages → Build and deployment → Source** seçeneğinin **GitHub Actions** olduğundan emin olun. İsterseniz aynı workflow'u **Actions → Deploy to GitHub Pages → Run workflow** üzerinden elle de başlatabilirsiniz.

Bu depo için yayın adresi: <https://ahmetyusufprojects.github.io/vlmtest/>.

## Yapı

- `src/services/openrouter.ts`: Model kataloğu, Vision API istemcisi, JSON ayrıştırma ve maliyet kestirimi.
- `src/utils/geometry.ts`: Koordinat dönüşümleri, kırpım/padding, IoU, deskew ve 4 noktalı homografi.
- `src/utils/sampleGenerator.ts`: Tarayıcı kanvasında sentetik sınav sorusu üretimi.
- `src/components/`: Kompakt üst bar, ayarlar çekmecesi, model seçici ve Pointer Events tabanlı etkileşimli kanvas.
- `src/tabs/`: Tekli kırpma, paralel model arenası, dört WF deneyi ve toplu/LoRA araçları.
