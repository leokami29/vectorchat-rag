export interface SampleDocument {
  id: string;
  title: string;
  sourceName: string;
  content: string;
}

export const SAMPLE_DOCUMENTS: SampleDocument[] = [
  {
    id: "sample-rag-guide",
    title: "Guía de arquitectura RAG con Next.js",
    sourceName: "guia-rag-nextjs.md",
    content: `# Guía de arquitectura RAG con Next.js

Esta guía describe cómo VectorChat implementa Retrieval-Augmented Generation sobre una base de datos vectorial.

## Flujo de indexación

El documento entra por una ruta del App Router. El servidor extrae el texto, lo parte en fragmentos con solapamiento y calcula un embedding por fragmento. Cada vector se guarda junto al texto original, el identificador del documento y el índice del fragmento.

El tamaño de chunk recomendado es de 520 caracteres con un solapamiento de 90 caracteres. El solapamiento evita que una definición quede cortada entre dos fragmentos y mejora la recuperación cuando la pregunta usa una frase que cruza el límite.

## Embeddings

En modo producción, los embeddings se piden a un proveedor compatible con OpenAI, por ejemplo text-embedding-3-small, que devuelve vectores de 1536 dimensiones. En la demo local, VectorChat usa un embedding TF-IDF determinista sobre palabras, bigramas y n-gramas de caracteres, también proyectado a 1536 dimensiones y normalizado con norma L2.

Dos textos parecidos quedan cerca en el espacio vectorial. La cercanía no se mide con distancia euclídea en esta aplicación: se mide con similitud coseno.

## pgvector y similitud coseno

PostgreSQL guarda los vectores con la extensión pgvector. La similitud coseno se obtiene con el operador de distancia coseno de pgvector, escrito como <=> . Ese operador calcula la distancia coseno entre dos vectores. La similitud coseno es 1 menos esa distancia. Un valor cercano a 1 indica que el fragmento y la pregunta apuntan en la misma dirección.

La consulta de recuperación ordena los fragmentos con ORDER BY embedding <=> consulta y limita el resultado a Top-K. Después se descartan los fragmentos cuya similitud queda por debajo del umbral configurado en el inspector RAG.

El índice recomendado es HNSW con vector_cosine_ops. HNSW acelera la búsqueda aproximada de vecinos sin recorrer todos los fragmentos cuando la colección crece.

## Generación con citas

El recuperador entrega los Top-K fragmentos al generador. El modelo, o el sintetizador de demo, debe responder solo con ese contexto y marcar cada afirmación con una cita clicable como [1] o [2]. El inspector RAG muestra el documento de origen, el índice del fragmento y la similitud coseno en porcentaje.

## Next.js

Las rutas de API viven en el App Router y se ejecutan en el servidor. La clave OPENAI_API_KEY nunca se envía al navegador. Si DATABASE_URL está definida, VectorChat usa PgVectorStore. Si no hay base de datos, usa LocalVectorStore con la misma interfaz VectorStore, de modo que el chat, el inspector y la ingesta no cambian.

## Buenas prácticas

Conviene limitar el tamaño de los archivos, validar el tipo .txt, .md o .pdf, y registrar en la interfaz qué motor está activo. Un reclutador debe poder distinguir la demo local del modo pgvector con LLM en vivo sin leer el código.
`,
  },
  {
    id: "sample-nimbus-faq",
    title: "FAQ de producto y precios de Nimbus Analytics",
    sourceName: "faq-nimbus-analytics.md",
    content: `# FAQ de producto y precios de Nimbus Analytics

Nimbus Analytics es una plataforma SaaS ficticia de tableros de producto. Esta FAQ es el documento de referencia para preguntas comerciales.

## Planes

El plan Starter cuesta 29 USD al mes e incluye 5.000 eventos, 2 asientos y retención de datos de 30 días. El plan Starter no incluye SSO ni exportación programada.

El plan Pro cuesta 79 USD al mes e incluye 50.000 eventos, 10 asientos y soporte prioritario por correo. El plan Pro también permite exportar reportes en CSV y conectar un almacén de datos.

El plan Enterprise tiene precio a medida. Incluye eventos ilimitados, SSO con SAML, SLA de 99.9 por ciento y un canal de soporte con tiempo de primera respuesta de 4 horas.

## Prueba y facturación

La prueba gratuita dura 14 días y no pide tarjeta. Al terminar la prueba, la cuenta pasa al plan Starter salvo que el equipo elija otro plan.

Los reembolsos se aceptan durante los primeros 7 días después del primer cobro. Después de esos 7 días no hay reembolso proporcional, pero la suscripción se puede cancelar y sigue activa hasta el final del periodo pagado.

La facturación es mensual o anual. El pago anual del plan Pro cuesta 790 USD y equivale a dos meses gratis frente a 12 pagos de 79 USD.

## Límites y seguridad

Nimbus Analytics cifra los datos en tránsito con TLS y en reposo con AES-256. Los clientes Enterprise pueden pedir residencia de datos en la Unión Europea.

El límite de la API del plan Pro es de 120 solicitudes por minuto. Si se supera ese límite, la API responde 429 y el cliente debe reintentar con espera exponencial.

## Soporte

El soporte del plan Starter responde en un máximo de 2 días hábiles. El soporte prioritario del plan Pro responde en un máximo de 8 horas hábiles. El soporte Enterprise incluye un canal dedicado.
`,
  },
  {
    id: "sample-onboarding",
    title: "Manual de onboarding de ingeniería",
    sourceName: "onboarding-ingenieria.md",
    content: `# Manual de onboarding de ingeniería

Este manual resume cómo trabaja el equipo de ingeniería durante las dos primeras semanas.

## Entorno

El entorno local usa Node.js 22, PostgreSQL 16 y un archivo .env.local que nunca se sube al repositorio. El comando de arranque es npm run dev. Antes del primer pull request, cada persona ejecuta npm run build y las pruebas del servicio que va a tocar.

Los secretos de staging viven en el gestor de secretos del equipo. Está prohibido pegar claves en tickets, chats o capturas de pantalla.

## Revisión de código

Toda pull request necesita al menos una aprobación de revisión de código antes de fusionarse a main. La persona autora no puede aprobar su propia pull request. La revisión comprueba tipos, pruebas, nombres y que el cambio se pueda explicar en una frase.

Los cambios de esquema de base de datos se envían en una migración aparte y se revisan con alguien de plataforma. No se fusiona un viernes después de las 15:00 salvo incidente.

## Despliegue

El despliegue a producción ocurre de martes a jueves. El pipeline construye la aplicación, ejecuta las pruebas y publica solo si la rama main está en verde. Si un despliegue falla, se revierte a la versión anterior y se abre un incidente.

## Guardia

La guardia de ingeniería rota cada semana y empieza el lunes a las 09:00. La persona de guardia responde alertas de severidad alta en menos de 15 minutos. Las alertas de severidad baja se atienden en horario laboral.

Durante la guardia no se planifican refactors grandes. El objetivo es restaurar el servicio y dejar una nota breve con la causa y el seguimiento.

## Comunicación

Las decisiones técnicas relevantes se escriben en un ADR corto: contexto, decisión y consecuencias. Las dudas de producto se resuelven en el canal de ingeniería, no por mensaje privado, para que el resto del equipo vea el criterio.
`,
  },
];

