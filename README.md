# 💀 Anatomiya Imtihon — Video Tayyorlanish Platformasi

Tibbiyot anatomiyasi bo'yicha imtihonga tayyorlanuvchilar uchun interaktiv video platform. Bilet va savol tizimi, YouTube video ko'rsatish, shaxsiy progress kuzatish va admin boshqaruv tizimi.

---

## 🚀 Xususiyatlar

### 👤 Foydalanuvchilar Tizimi
- Email & parol orqali **ro'yxatdan o'tish** va **tizimga kirish**
- Har bir foydalanuvchi uchun shaxsiy progress, eslatmalar va saqlanganlar
- **Ikki rejimli backend**: Supabase yoki mahalliy (LocalStorage) fallback
- Admin roli boshqaruvi

### 📚 O'quv Funksiyalari
- Biletlar va savollari bo'yicha navigatsiya
- YouTube videolar to'g'ridan-to'g'ri platformada ko'rish
- ⏮ / ⏭ navigatsiya tugmalari
- `Ctrl + ← / →` klaviatura yorliqlari
- Videosiz savollar uchun **qizil nuqta indikatorlar** ⚠️

### 📊 Progress va Kuzatuv
- **O'rgandim ✔️** tugmasi — o'rganilgan savollarni belgilash
- Sidebar'da foydalanuvchi progress-bar (o'rganilgan % ko'rsatadi)
- Yashil ✓ belgisi sidebar'da o'rganilgan savollarda
- **🔖 Saqlanganlar (Bookmarks)** — savollarni keyinroq uchun saqlash

### 📝 Shaxsiy Eslatmalar (Notes)
- Har bir savol uchun shaxsiy eslatma yozish
- **Avtomatik saqlash** (500ms debounce)
- Bazada foydalanuvchi ID bilan bog'liq

### ⚙️ Admin Boshqaruvi
- Video havola qo'shish, tahrirlash, o'chirish
- Ko'p manba (multi-source) qo'llab-quvvatlash
- TSV **Export/Import** Google Sheets bilan
- **data.json** fayl boshqaruvi

---

## 📁 Loyiha Tuzilmasi

```
EXAM ANATOMY/
├── index.html       # Asosiy HTML sahifa
├── style.css        # Barcha stillar
├── app.js           # Asosiy mantiq va DB adapter
├── config.js        # Supabase konfiguratsiyasi (sozlash uchun)
├── data.json        # Bilet va savol ma'lumotlari
└── server.js        # Ma'lumot saqlash uchun Node.js server
```

---

## ⚡ Tez Boshlash

### 1. Mahalliy Rejim (LocalStorage — hech narsa kerak emas)

`config.js` faylini **bo'sh** qoldiring:
```javascript
window.SUPABASE_CONFIG = {
  url: "",
  anonKey: ""
};
```
`index.html` ni to'g'ridan-to'g'ri brauzerda oching yoki server orqali ishga tushiring:
```bash
node server.js
# http://localhost:3000 ga o'ting
```

**Mahalliy rejimda admin:**
- Birinchi ro'yxatdan o'tish uchun email: `admin@gmail.com` yoki `admin@...` bilan boshlanuvchi email ishlating (avtomatik admin roli beriladi)

---

### 2. Supabase Rejimi (Haqiqiy ma'lumotlar bazasi)

#### Supabase da sozlash:

1. [supabase.com](https://supabase.com) da yangi loyiha yarating
2. `Settings > API` dan **Project URL** va **anon public key** ni nusxalang
3. `config.js` faylini to'ldiring:
```javascript
window.SUPABASE_CONFIG = {
  url: "https://XXXXX.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6..."
};
```

4. Supabase SQL Editor da quyidagi jadvallarni yarating:

```sql
-- Foydalanuvchi profillari
CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id),
  role TEXT DEFAULT 'user' NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Foydalanuvchi progressi (o'rganilganlar, saqlanganlar, eslatmalar)
CREATE TABLE user_progress (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) NOT NULL,
  question_id TEXT NOT NULL,
  is_learnt BOOLEAN DEFAULT FALSE,
  is_bookmarked BOOLEAN DEFAULT FALSE,
  note TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, question_id)
);

-- RLS (Row Level Security) yoqish
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_progress ENABLE ROW LEVEL SECURITY;

-- Foydalanuvchi faqat o'z ma'lumotlarini ko'rsin
CREATE POLICY "profiles_own" ON profiles FOR ALL USING (auth.uid() = id);
CREATE POLICY "progress_own" ON user_progress FOR ALL USING (auth.uid() = user_id);
```

5. Admin huquqi berish (foydalanuvchi ro'yxatdan o'tgandan keyin):
```sql
UPDATE profiles SET role = 'admin' WHERE id = 'FOYDALANUVCHI_UUID';
```

---

## 🛠 Ma'lumot Boshqaruvi

Admin rejimida ma'lumotlarni boshqarish:

| Amal | Tavsif |
|------|---------|
| 📤 Eksport | Barcha savollarni TSV formatda chiqarish (Google Sheets uchun) |
| 📥 Import | Google Sheets dan ma'lumotlarni import qilish |
| 💾 Saqlash | Ma'lumotlarni `data.json` ga yozish |
| 🗑 O'chirish | Savol va uning videolarini o'chirish |

**TSV format:** `Bilet № | Savol | Turi | YouTube Manbalar`

---

## 🔑 Klaviatura Yorliqlari

| Tugma | Amal |
|-------|------|
| `Ctrl + →` | Keyingi savol |
| `Ctrl + ←` | Oldingi savol |

---

## 📱 Mobil Qo'llab-quvvatlash

- Responsive dizayn barcha ekran o'lchamlarida
- Hamburger menyu ☰ sarlavha yonida
- Touch-friendly navigatsiya tugmalari

---

## 🧑‍💻 Ishlab chiquvchi uchun

```bash
# Node.js server (data.json saqlash uchun)
node server.js

# Port o'zgartirish
PORT=4000 node server.js
```
