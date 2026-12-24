# Configuración de Google Cloud y OAuth 2.0 (10 pasos)

Esta app funciona **100 % serverless** usando Google Sheets y Google Drive de tu propia cuenta ($0 costo de servidor).

1. Ve a [Google Cloud Console](https://console.cloud.google.com/) e inicia sesión con tu cuenta de Google.
2. Crea un proyecto nuevo llamado **`ListasDeComprasApp`**.
3. Ve a **APIs y servicios → Biblioteca** y habilita estas dos APIs:
   - **Google Sheets API**
   - **Google Drive API**
4. Ve a **APIs y servicios → Pantalla de consentimiento de OAuth**:
   - Tipo de usuario: **Externo**.
   - Nombre de la app: `Listas de Compras`.
   - Correo de asistencia: tu Gmail.
5. En **Permisos (Scopes)** agrega:
   - `openid`, `email`, `profile`
   - `https://www.googleapis.com/auth/spreadsheets`
   - `https://www.googleapis.com/auth/drive`
6. En **Usuarios de prueba**, agrega tu correo de Gmail y el correo de las personas con quienes compartirás listas (ej. tu esposa).
7. Ve a **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**:
   - **Tipo de aplicación:** `Aplicación web`
   - **Orígenes autorizados de JavaScript:**
     - `http://localhost:5173` (desarrollo local)
     - `http://127.0.0.1:4173` (pruebas)
     - `https://TU_USUARIO.github.io` (GitHub Pages / PWA en iPhone)
     - `https://localhost` (Capacitor Android/iOS)
8. (Opcional para Android/iOS nativo) Crea un ID de cliente OAuth adicional de tipo **Android** (paquete `com.listasdecompras.app`) y otro de tipo **iOS** (bundle ID `com.listasdecompras.app`).
9. Copia el **ID de cliente Web** y pégalo en un archivo `.env` en la raíz del repositorio:
   ```env
   VITE_GOOGLE_CLIENT_ID=TU_CLIENT_ID.apps.googleusercontent.com
   ```
10. Para el workflow automático de GitHub Actions, guarda ese mismo valor en **GitHub → Settings → Secrets and variables → Actions → New repository secret** con el nombre `VITE_GOOGLE_CLIENT_ID`.
