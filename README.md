# ShortFinder // Analizador de Tendencias & Engagement en YouTube Shorts

Aplicación web full-stack diseñada para identificar, filtrar y rankear contenido viral de formato corto en YouTube utilizando algoritmos propios de puntuación de *engagement*, gestión inteligente de cuotas de API y caché persistente en disco.

---

## 🌐 Demostración en Vivo (Live Demo)

Puedes explorar la aplicación desplegada en producción en el siguiente enlace:

👉 **[https://ytshortfinder.anothercol.dev/](https://ytshortfinder.anothercol.dev/)**

> **Nota para Reclutadores y Evaluadores Técnicos:** El entorno de producción está protegido mediante control de acceso y gestión de sesiones para preservar la cuota diaria de la API de Google Cloud. **Si eres un reclutador o líder técnico y te interesa probar la herramienta en vivo, envíame un correo y con gusto te facilito una credencial de acceso temporal.**

---

## 🎯 Propósito y Alcance del Proyecto

Este proyecto fue concebido para resolver una necesidad real de investigación de contenidos: detectar videos cortos de alto rendimiento en ventanas de tiempo recientes (1 a 30 días) sin depender de suscripciones SaaS costosas, optimizando al máximo cada unidad de cuota consumida en la YouTube Data API v3.

### ¿Qué hace?
* **Extracción y Filtrado Multicriterio:** Búsqueda global o por palabra clave con segmentación de mercado (Latinoamérica / Español estricto / Mercado US en Inglés) y ventana temporal configurable.
* **Detección Resiliente de Formato Vertical:** Combinación de metadatos de duración oficial, etiquetas y verificación HTTP `HEAD` con manejo de redirecciones y cookies de consentimiento para evitar bloqueos desde IPs de servidores/VPS.
* **Cálculo de Engagement y Score Ponderado:** Evaluación matemática de cada candidato combinando vistas totales, ratio de *likes*, densidad de comentarios y frescura de publicación.
* **Sistema de Caché Compartida e Historial por Usuario:** Almacenamiento en archivos JSON con TTL configurable y rotación automática (`MAX_FILES`), compartiendo resultados entre usuarios cuando los filtros coinciden (0 consumo de cuota) mientras mantiene un historial reciente individual por sesión.
* **Seguridad y Control de Sesión:** Autenticación sin envío de credenciales en texto plano (hash SHA-256 mediante Web Crypto API en cliente), emisión de tokens de sesión firmados con HMAC-SHA256, expiración configurable y *rate limiting* por ruta.
* **Exportación de Reportes:** Generación instantánea de reportes ejecutivos descargables en formato `.txt` y copiado rápido de etiquetas.

### ¿Qué NO hace?
* **No realiza descarga de archivos multimedia (MP4/MP3):** La herramienta analiza métricas y enlaces directos; no descarga ni almacena videos de YouTube.
* **No ejecuta scraping masivo no autorizado:** Toda la extracción de métricas principales se realiza a través de endpoints oficiales de la YouTube Data API v3, respetando límites diarios configurables (`MAX_DAILY_YOUTUBE_SEARCHES`).
* **No incluye integración con TikTok o Instagram en esta versión:** El alcance actual está centrado exclusivamente en el ecosistema de YouTube.

---

## 🏗️ Stack Tecnológico y Decisiones de Arquitectura

* **Backend:** Node.js 22 + TypeScript + Express 5.
* **Criptografía y Seguridad:** Módulo nativo `node:crypto` (SHA-256, comparación en tiempo constante `timingSafeEqual`, firmas HMAC-SHA256) y `express-rate-limit`.
* **Frontend:** Vanilla HTML5, CSS3 (estética minimalista/brutalista oscura) y JavaScript ES6+ con Web Crypto API nativa, sin frameworks pesados ni sobrecarga de dependencias en cliente.
* **Persistencia:** Sistema de archivos local estructurado en JSON con políticas de expiración (TTL) y limpieza automática, eliminando la necesidad de motores de base de datos externos para cargas ligeras.
* **Infraestructura y Despliegue:** Contenedorización multi-etapa con Docker / Docker Compose y proxy inverso con **Caddy** para emisión y renovación automática de certificados TLS/HTTPS.

---

## 📋 Requerimientos Previos y Extras Necesarios

Para ejecutar este proyecto de forma local o en tu propio servidor necesitarás:

1. **Node.js** v20.0 o superior (o **Docker** y **Docker Compose** si se despliega en contenedor).
2. **Google Cloud API Key (Extra obligatorio):**
   * Crea un proyecto en [Google Cloud Console](https://console.cloud.google.com/).
   * Habilita la API **YouTube Data API v3**.
   * Genera una **Clave de API** en *APIs y servicios > Credenciales*. *(Nota: Google otorga una cuota gratuita de 10,000 unidades diarias por proyecto; este sistema incorpora controles internos para no excederla).*

---

## 📦 Dependencias Principales

### Producción (`dependencies`)
* `express`: Servidor HTTP y enrutamiento REST.
* `cors`: Control de orígenes cruzados configurable por entorno.
* `dotenv`: Carga de variables de configuración.
* `express-rate-limit`: Protección contra fuerza bruta en login y abuso de consultas.

### Desarrollo (`devDependencies`)
* `typescript`, `tsx`, `@types/node`, `@types/express`, `@types/cors`.

---

## 🚀 Instalación y Ejecución Local

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/TU_USUARIO/TU_REPOSITORIO.git
   cd TU_REPOSITORIO
   ```

2. **Instalar dependencias:**
   ```bash
   npm install
   ```

3. **Configurar variables de entorno:**
   Crea un archivo `.env` a partir de la plantilla incluida:
   ```bash
   cp .env.example .env
   ```
   Edita `.env` y completa tus parámetros:
   ```env
   PORT=3000
   YOUTUBE_API_KEY=TU_API_KEY_DE_GOOGLE_CLOUD

   # Claves de acceso válidas separadas por coma (incluye DEMO para pruebas sin cuota)
   ACCESS_TOKENS=MI_CLAVE_ADMIN,DEMO

   # Secreto para firmar tokens de sesión HMAC-SHA256 y tiempo de vida en horas
   SESSION_SECRET=CAMBIA_ESTO_POR_UNA_CADENA_ALEATORIA_SEGURA
   SESSION_TTL_HOURS=4

   # Configuración de caché y protección de cuota
   CACHE_DIR=cache_shorts
   CACHE_MAX_FILES=30
   CACHE_TTL_HOURS=12
   MAX_DAILY_YOUTUBE_SEARCHES=35
   ALLOWED_ORIGIN=*
   ```

4. **Ejecutar en modo desarrollo:**
   ```bash
   npm run dev
   ```
   Abre `http://localhost:3000` en tu navegador e ingresa cualquiera de las claves definidas en `ACCESS_TOKENS` (puedes usar `DEMO` para visualizar resultados de ejemplo sin consumir cuota real de YouTube).

5. **Compilar para producción (sin Docker):**
   ```bash
   npm run build
   npm start
   ```

---

## 🐳 Despliegue con Docker

El proyecto incluye un `Dockerfile` multi-etapa y un `docker-compose.yml` listos para producción con volumen persistente para la caché:

```bash
cp .env.example .env
# Configura tus variables en .env
docker compose up -d --build
```

El servicio quedará escuchando en `127.0.0.1:3000`, listo para ser expuesto detrás de un proxy inverso con HTTPS (como Caddy o Nginx).

---

## 📄 Derechos de Autor

© 2026 Anothercoldev. Todos los derechos reservados.  
Código publicado exclusivamente con fines de demostración técnica y evaluación de portafolio profesional.