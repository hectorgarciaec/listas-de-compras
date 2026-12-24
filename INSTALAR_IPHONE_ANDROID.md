# Cómo instalar en Android (`.apk`) y iPhone (iOS)

## Android (`.apk` nativo)

### Opción A: Archivo compilado localmente
Si compilaste localmente, el archivo está en:
`android/app/build/outputs/apk/debug/app-debug.apk`

1. Copia el archivo `.apk` a tu teléfono Android (por Google Drive, cable USB o WhatsApp).
2. Ábrelo desde el administrador de archivos.
3. Si Android pregunta, habilita **Instalar apps desconocidas** para ese navegador/gestor.
4. Pulsa **Instalar**.

### Opción B: Desde GitHub Actions (sin instalar Android Studio)
1. Sube este repositorio a GitHub.
2. En la pestaña **Actions**, entra al último run de **Build APK & Deploy PWA**.
3. Descarga el artefacto **`listas-de-compras-android-apk`**, descomprímelo e instala `app-debug.apk`.

---

## iPhone (iOS)

### Opción A: Instalación PWA a pantalla completa en 2 toques (Sin firma paga ni vencimiento cada 7 días)
1. En GitHub, ve a **Settings → Pages** y selecciona **Source: GitHub Actions**.
2. Tras ejecutarse el workflow, abre la URL de tu app en **Safari** desde tu iPhone (`https://TU_USUARIO.github.io/TU_REPO/`).
3. Toca el botón **Compartir** (cuadrado con flecha hacia arriba).
4. Selecciona **Agregar a pantalla de inicio**.
5. Listo: aparecerá el ícono **Compras** en tu iPhone, abriendo a pantalla completa con safe-areas nativas, cámara y modo offline.

### Opción B: Compilación nativa con Xcode / TestFlight
El proyecto nativo ya está preparado en la carpeta `ios/`. En una Mac con Xcode:
```bash
npm install
npm run build
npx cap sync ios
npx cap open ios
```
Selecciona tu equipo de Apple Developer, tu iPhone físico o TestFlight, y pulsa **Run**.
