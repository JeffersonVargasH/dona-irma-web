# Doña Irma — Tamales y Humitas en Cajamarca (`dona-irma-web`)

Landing page oficial para **Doña Irma**, negocio local en Cajamarca, Perú dedicado a la venta de tamales y humitas para disfrutar en familia, reuniones, celebraciones y eventos.

---

## 1. Justificación Tecnológica y Arquitectura

Para este proyecto se eligió una **arquitectura estática modular (HTML5 semántico + CSS3 modular con Custom Properties + Vanilla JavaScript)** sin frameworks pesados (como Next.js o React).

**¿Por qué es la mejor decisión técnica para Doña Irma?**
1. **Rendimiento instantáneo en móviles**: Muchos clientes abrirán el enlace desde WhatsApp o redes sociales con datos móviles en Cajamarca. Al no cargar *bundles* de JavaScript innecesarios, la página carga de inmediato.
2. **Cero mantenimiento de dependencias**: No requiere actualizar paquetes de `npm` cada mes ni lidiar con vulnerabilidades de librerías de terceros.
3. **SEO y Open Graph nativos**: El HTML está renderizado de origen con todas las etiquetas meta y Open Graph listas para que WhatsApp muestre la vista previa al compartir el enlace.
4. **Despliegue directo y gratuito**: Funciona de forma inmediata en **Vercel**, GitHub Pages o cualquier hosting estático sin pasos complejos de compilación.

---

## 2. Estructura del Proyecto

```text
dona-irma-web/
├── index.html                           # Estructura semántica principal, SEO y Open Graph
├── favicon.png                          # Favicon oficial generado desde el emblema original
├── vercel.json                          # Configuración lista para despliegue en Vercel
├── .gitignore                           # Exclusión de archivos temporales y secretos
├── README.md                            # Documentación técnica y guía de despliegue
├── css/
│   ├── variables.css                    # Paleta de colores, fuentes, espaciados y tokens
│   ├── base.css                         # Reset, tipografía base, botones y accesibilidad
│   └── components.css                   # Estilos de Header, Hero, Productos, Eventos y Responsive
├── js/
│   └── main.js                          # Configuración central de WhatsApp y menú móvil accesible
└── assets/
    └── images/
        ├── logo-header-original.png     # Logotipo horizontal oficial (Header)
        ├── logo-emblema-original.png    # Emblema ovalado oficial (Footer / Identidad)
        ├── og-cover.png                 # Portada Open Graph para compartir en WhatsApp y redes
        ├── hero-referencia.jpg          # Fotografía ilustrativa de respaldo
        ├── tamales-referencia.jpg       # Fotografía ilustrativa de tamales (reemplazable)
        └── humitas-referencia.jpg       # Fotografía ilustrativa de humitas (reemplazable)
```

---

## 3. Cómo Ejecutar el Proyecto Localmente en Windows y VS Code

No necesitas instalar Node.js ni bases de datos para ejecutar o editar el proyecto.

### Opción A: Con la extensión Live Server en VS Code (Recomendada)
1. Abre Visual Studio Code.
2. Ve a `Archivo > Abrir carpeta...` y selecciona la carpeta del proyecto (`proyecto-dona-irma` o `dona-irma-web`).
3. Si tienes la extensión **Live Server**, haz clic derecho sobre `index.html` y selecciona **"Open with Live Server"**.

### Opción B: Con Python o Node desde la terminal
Abre la terminal integrada en VS Code (`Ctrl + Ñ` o `` Ctrl + ` ``) y ejecuta:

```powershell
# Si tienes Python instalado:
python -m http.server 8080

# O si tienes Node.js instalado:
npx serve .
```
Luego abre `http://localhost:8080` en tu navegador.

---

## 4. Cómo Personalizar Imágenes y Datos Pendientes de Confirmación

### Reemplazar las fotografías referenciales por fotos reales
Las imágenes actuales están etiquetadas de forma transparente como **imágenes referenciales**. Cuando tengas las fotos reales de Doña Irma:
1. Guarda tus fotos optimizadas (formato `.jpg` o `.webp`) dentro de `assets/images/`.
2. Puedes nombrarlas igual (`hero-referencia.jpg`, `tamales-referencia.jpg`, `humitas-referencia.jpg`) o actualizar el atributo `src="..."` en `index.html`.
3. Elimina la etiqueta `<span class="photo-disclaimer-badge">Imagen referencial</span>` en `index.html`.

### Confirmar datos comerciales en el código
- **Números y mensajes de WhatsApp**: Están centralizados en `js/main.js` (objeto `WHATSAPP_CONFIG`) y en los atributos `href` de `index.html`:
  - **Línea Principal (Oficial)**: `947 478 186` (`51947478186`) — atiende todos los pedidos, consultas, tamales, humitas, recojo y delivery.
  - **Línea Alternativa / Respaldo**: `981 194 366` (`51981194366`) — segunda línea disponible para cualquier consulta o pedido si el cliente lo prefiere o como respaldo.
- **Ubicación y Condiciones de Eventos**: En `index.html` (secciones `#eventos` y `#entrega-pagos`), una vez que el negocio confirme de forma definitiva la dirección exacta y las condiciones de eventos, puedes retirar las etiquetas `.badge-pending` y `.conditions-badge`.

---

## 5. Cómo Subir el Proyecto a GitHub (`dona-irma-web`)

1. Abre una terminal en la carpeta del proyecto desde VS Code y ejecuta:
   ```powershell
   git init
   git add .
   git commit -m "feat: lanzamiento inicial de landing page Doña Irma"
   git branch -M main
   ```
2. Entra a tu cuenta de [GitHub](https://github.com/new) y crea un nuevo repositorio llamado **`dona-irma-web`** (sin inicializar con README ni `.gitignore`, ya que el proyecto los incluye).
3. Conecta tu repositorio local y sube los cambios:
   ```powershell
   git remote add origin https://github.com/TU_USUARIO/dona-irma-web.git
   git push -u origin main
   ```

---

## 6. Cómo Desplegar en Vercel y Actualizar Posteriormente

### Primer despliegue en Vercel
1. Ingresa a [vercel.com](https://vercel.com/) e inicia sesión con tu cuenta de GitHub.
2. Haz clic en **"Add New..." > "Project"**.
3. Busca el repositorio **`dona-irma-web`** y haz clic en **"Import"**.
4. En la configuración del proyecto:
   - **Framework Preset**: `Other` (sitio estático).
   - **Root Directory**: `./` (por defecto).
   - **Build Command**: *(déjalo vacío)*.
   - **Output Directory**: `.` *(por defecto)*.
5. Haz clic en **"Deploy"**. En menos de 30 segundos tendrás tu URL pública lista para compartir por WhatsApp.

### Cómo actualizar la web más adelante
Cada vez que edites textos, precios o reemplaces las fotos en VS Code, solo ejecuta en tu terminal:
```powershell
git add .
git commit -m "update: actualización de fotos y datos confirmados"
git push
```
Vercel detectará el cambio en GitHub y actualizará la página web automáticamente.

