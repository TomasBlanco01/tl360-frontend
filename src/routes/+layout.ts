// Las pantallas con sesión (el JWT vive en localStorage, el servidor no lo ve) se sirven solo del
// lado del cliente. Las públicas (portada, directorio, ficha, privacidad, publicitar) activan
// ssr en su +page.ts para que los buscadores y las vistas previas lean el contenido.
export const ssr = false;
