# Log Pose TCG — One Piece Card Collection Tracker (Web + Android)

Aplicación multiplataforma (**Web / PWA + Android con Capacitor**) para llevar el control de tu colección de cartas de **One Piece TCG**, con soporte para expansiones (`OP01`, `OP02`, `OP05`, `OP09`, `EB01`, `PRB01`, `ST01`...), variantes (**Normal, Parallel / Alt Art, Alt Leader, SP, Manga, Jolly Roger Foil**), idiomas (**EN / JP**) y sincronización gratuita en la nube con **Supabase**.

## 1. Correr en Web (desarrollo)

```bash
npm install
npm run dev
```

Funciona de inmediato en **Modo Local** (guardando en `localStorage`) con opción de exportar/importar backup JSON.

## 2. Conectar Supabase (Plan Free)

1. Creá una cuenta y un proyecto gratuito en [supabase.com](https://supabase.com).
2. Abrí **SQL Editor → New query**, pegá el contenido de `supabase/schema.sql` y ejecutalo (**Run**).
3. En **Settings → API**, copiá el `Project URL` y la `anon public` key.
4. Creá un archivo `.env` en la raíz (usando `.env.example` como base):

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key
```

5. Reiniciá `npm run dev` y hacé clic en **Conectar nube** para crear tu cuenta y sincronizar automáticamente entre PC y celular.

## 3. Compilar para Android (Capacitor)

```bash
# 1. Crear el proyecto nativo Android (solo la primera vez)
npm run android:init

# 2. Compilar la web y sincronizarla dentro de Android
npm run android:sync

# 3. Abrir en Android Studio para generar APK / correr en tu celu
npm run android:open
```
