# Hata Yakalayici (FaultTrace)

Bir web sitesinde hata oluştuğunda, hataya kadar geçen son 30 saniyeyi
kullanıcının cihazında sessizce kaydeden, otomatik olarak site sahibine
ulaştıran ve geliştiricinin o anı kendi ekranında birebir yeniden
izlemesini sağlayan, açık kaynak, gizlilik odaklı bir "kara kutu" aracı.

## Nasıl çalışır

1. `recorder` SDK'sı sitenin koduna gömülür, ziyaretçinin tarayıcısında
   çalışır. Son 30 saniyeyi bellekte tutar (ring buffer), hiçbir şey
   diske/internete gitmez.
2. Gerçek bir JS hatası veya yakalanmamış Promise reddi olursa
   (`window.onerror` / `unhandledrejection`), o ana kadarki kayıt
   otomatik olarak Supabase'e gönderilir. Hassas alanlar (şifre, token,
   kart no vb.) gönderilmeden önce redakte edilir.
3. Site sahibi `player` sayfasını açar, gelen hata raporlarının listesini
   görür, birine tıklayınca o anı rrweb-player ile birebir izler
   (fare, tıklama, DOM değişiklikleri + network log).

## Paketler

- `packages/recorder` - tarayıcıya gömülen SDK. rrweb ile DOM/mouse/click
  olaylarını, ayrıca fetch/XHR çağrılarını kaydeder. Hassas alanlar kayıt
  anında redakte edilir. Son N saniye dışındaki olaylar otomatik silinir.
- `packages/player` - Supabase'e gelen hata raporlarının listesini
  gösteren ve birini açıp rrweb-player ile oynatan dashboard. Elle JSON
  dosyası yüklemeyi de destekler.
- `packages/demo` - recorder'ı gerçek bir sayfada deneyen test ortamı.

## Kullanım (recorder)

```ts
import { ReplayRecorder } from "@hata-yakalayici/recorder";

const recorder = new ReplayRecorder({ bufferSeconds: 30 });
recorder.start();

// Supabase'e otomatik gönderim:
recorder.captureOnError({
  uploadUrl: "https://<proje>.supabase.co/rest/v1/error_reports",
  uploadHeaders: { apikey: "...", Authorization: "Bearer ...", Prefer: "return=minimal" },
});

// uploadUrl verilmezse eski davranış: dosyayı yerel olarak indirir.
```

## Supabase şeması

```sql
create table public.error_reports (
  id uuid primary key default gen_random_uuid(),
  captured_at timestamptz not null,
  received_at timestamptz not null default now(),
  page_url text,
  snapshot jsonb not null
);

alter table public.error_reports enable row level security;
create policy "anon_select_error_reports" on public.error_reports for select to anon using (true);

-- Ekleme: alan uzunlugu/boyutu dogrulamasi yapar, acik check(true) degil.
create policy "anon_insert_error_reports" on public.error_reports
  for insert to anon
  with check (
    captured_at is not null
    and snapshot is not null
    and pg_column_size(snapshot) < 2000000
    and (page_url is null or char_length(page_url) < 2048)
    and (error_message is null or char_length(error_message) < 2000)
    and (user_agent is null or char_length(user_agent) < 512)
  );

-- Kaba bir global rate limit: son 1 dakikada 60'tan fazla rapor geldiyse
-- yeni eklemeyi reddeder (per-client kimlik olmadigi icin oldukca kaba,
-- ama bir hata dongusunun tabloyu doldurmasini engeller).
create or replace function public.enforce_error_reports_rate_limit()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.error_reports where received_at > now() - interval '1 minute') >= 60 then
    raise exception 'rate limit exceeded: too many error reports in the last minute';
  end if;
  return new;
end;
$$;

create trigger error_reports_rate_limit
  before insert on public.error_reports
  for each row execute function public.enforce_error_reports_rate_limit();
```

> MVP sınırlaması: `anon` rolüne okuma izni hâlâ açık, yani publishable
> key'i bilen herkes raporları okuyabilir. Ekleme tarafı artık boyut/uzunluk
> doğrulaması ve kaba bir rate limit ile korunuyor; gerçek/çok kullanıcılı
> kullanımdan önce okuma tarafına kimlik doğrulama eklenmeli.

## Kurulum

> `supabase-config.ts` dosyaları repoya dahil değil (`.gitignore`'da).
> Kendi sitende kullanmak için önce kendi Supabase projeni kurman
> gerekir.

1. Kendi Supabase projeni oluştur, yukarıdaki şemayı (tablo, policy,
   trigger) o projede çalıştır.
2. Proje URL'ini ve publishable key'ini al (Supabase Dashboard →
   Project Settings → API).
3. `packages/demo/src/supabase-config.example.ts` dosyasını
   `supabase-config.ts` olarak, `packages/player/src/supabase-config.example.ts`
   dosyasını da aynı şekilde kopyala; içindeki `SUPABASE_URL` ve
   `SUPABASE_PUBLISHABLE_KEY` değerlerini kendi bilgilerinle değiştir.
4. Kur ve çalıştır:

```powershell
npm install
npm run build:recorder
```

`baslat.bat` demo (5191) ve player (5190) sunucularını açıp tarayıcı
sekmelerini otomatik başlatır.

## Yol haritası

MVP kapsamı: sessiz kayıt, redaction, otomatik Supabase'e gönderim,
dashboard + replay. "Hatalı veriyi geliştiricinin elle düzeltip o andan
devam ettirerek test etmesi" özelliği (network mock interception + state
replay) kapsamlı bir v2 hedefi olarak planlanıyor, MVP'ye dahil değil.
