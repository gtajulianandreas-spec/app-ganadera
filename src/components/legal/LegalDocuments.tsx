import React from 'react';
import { ShieldCheck, Scale, Globe, Lock, Database, Bot, FileText, AlertCircle } from 'lucide-react';

export const LEGAL_EFFECTIVE_DATE = '20 de diciembre de 2026';
export const LEGAL_POLICY_VERSION = '2026-12-v3';
export const LEGAL_CONTACT_EMAIL = 'julian.carreno.galvis@gmail.com';

export const PrivacyPolicyBody: React.FC = () => (
  <div className="space-y-5 text-xs sm:text-[13px] text-[#35453E] leading-relaxed">
    <div className="rounded-xl border border-[#DCE6D0] bg-[#F4F8EE] p-3.5 text-[#1E4438]">
      <strong className="font-bold">Resumen de Cumplimiento:</strong> MUUMORIA aplica minimización de datos,
      cifrado en tránsito (TLS 1.3), hashing Argon2id para contraseñas, sesiones opacas en cookies{' '}
      <code>HttpOnly</code>, aislamiento multi-inquilino en PostgreSQL (Row-Level Security) y eliminación
      autoservicio de cuenta.
    </div>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <Scale className="w-4 h-4 text-[#2F5D3A]" />
        <span>1. Responsable del Tratamiento y Marco Normativo</span>
      </h3>
      <p>
        El tratamiento de los datos personales recolectados a través de <strong>MUUMORIA — Gestión Ganadera Integral</strong>{' '}
        (disponible en <code>https://muumoria.vercel.app</code>) se rige principalmente por la{' '}
        <strong>Ley Estatutaria 1581 de 2012</strong> y el <strong>Decreto Único Reglamentario 1074 de 2015</strong>{' '}
        de la República de Colombia, la <strong>Ley Orgánica de Protección de Datos Personales (LOPDP)</strong> de la
        República del Ecuador y el <strong>Artículo 28 de la Constitución / LECDI</strong> de la República Bolivariana
        de Venezuela, según la residencia del titular. <em>[Revisión legal recomendada por jurisdicción.]</em>
      </p>
      <p>
        Canal oficial de contacto para consultas, reclamos de Habeas Data y solicitudes de supresión:{' '}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold text-[#173B33] underline">
          {LEGAL_CONTACT_EMAIL}
        </a>
        .
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <Database className="w-4 h-4 text-[#2F5D3A]" />
        <span>2. Datos Recolectados y Principio de Minimización</span>
      </h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <strong>Identidad y Acceso:</strong> Nombre completo, dirección de correo electrónico verificada, foto de
          perfil opcional e identificador de proveedor externo (cuando eliges iniciar sesión con Google).
        </li>
        <li>
          <strong>Información Ganadera y Productiva:</strong> Fincas, lotes, potreros, animales, pesajes, registros de
          ordeño, chequeos reproductivos, eventos sanitarios y movimientos financieros ingresados por el usuario. Esta
          información se almacena primero localmente en tu dispositivo (IndexedDB) y se sincroniza con la nube
          únicamente cuando inicias sesión.
        </li>
        <li>
          <strong>Seguridad Operacional:</strong> Registros de sesiones activas, agente de usuario resumido y hash
          criptográfico irreversible (HMAC-SHA256 con pepper de servidor) de la dirección IP para prevenir ataques de
          fuerza bruta, fraude y accesos no autorizados.
        </li>
        <li>
          <strong>Evidencia de Consentimiento:</strong> Fecha, hora y versión de la política y términos aceptados
          expresamente.
        </li>
      </ul>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <ShieldCheck className="w-4 h-4 text-[#2F5D3A]" />
        <span>3. Uso Limitado de Datos de Google (Google API Services User Data Policy)</span>
      </h3>
      <p>
        Cuando utilizas <strong>Continuar con Google</strong>, MUUMORIA solicita únicamente los permisos mínimos de
        identidad (<code>openid</code>, <code>email</code> y <code>profile</code>) para crear o autenticar tu cuenta.
        El uso y transferencia de información recibida de las APIs de Google se adhiere estrictamente a la{' '}
        <strong>Google API Services User Data Policy</strong>, incluidos los requisitos de{' '}
        <strong>Uso Limitado (Limited Use)</strong>. MUUMORIA no vende tus datos, no los utiliza para publicidad
        dirigida ni los comparte con terceros para entrenar modelos de inteligencia artificial.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <Lock className="w-4 h-4 text-[#2F5D3A]" />
        <span>4. Medidas Técnicas de Seguridad y Almacenamiento</span>
      </h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <strong>Contraseñas:</strong> Almacenadas exclusivamente mediante hash <strong>Argon2id</strong> (parámetros
          OWASP) con verificación preventiva contra filtraciones conocidas mediante k-anonimato sin exponer la clave.
        </li>
        <li>
          <strong>Sesiones y Cookies:</strong> Tokens opacos de alta entropía almacenados como hash SHA-256 en el
          servidor y entregados en cookies <code>HttpOnly</code>, <code>Secure</code> y <code>SameSite=Lax</code>, con
          protección CSRF y expiración por inactividad. Nunca se almacenan tokens de sesión en <code>localStorage</code>.
        </li>
        <li>
          <strong>Aislamiento y Transporte:</strong> Todo tráfico se cifra mediante HTTPS/TLS con cabecera HSTS. Las
          tablas de fincas y registros en PostgreSQL aplican políticas obligatorias de aislamiento por usuario (
          <code>FORCE ROW LEVEL SECURITY</code>).
        </li>
      </ul>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <Bot className="w-4 h-4 text-[#2F5D3A]" />
        <span>5. Asistente de Inteligencia Artificial</span>
      </h3>
      <p>
        Si utilizas el asistente técnico integrado en modo nube (requiere sesión iniciada), únicamente se envían
        métricas numéricas agregadas del hato y tu pregunta (redactando correos o teléfonos obvios) hacia{' '}
        <strong>Google Gemini API</strong>. Mientras se utilice el nivel gratuito del proveedor,{' '}
        <strong>evita incluir datos personales o confidenciales</strong> en el texto de consulta. Puedes activar en todo
        momento el <strong>Modo 100% local (sin nube IA)</strong> dentro del propio asistente para que ninguna consulta
        salga de tu dispositivo.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <Globe className="w-4 h-4 text-[#2F5D3A]" />
        <span>6. Proveedores Tecnológicos y Transferencia Internacional</span>
      </h3>
      <p>
        Para prestar el servicio en la nube, MUUMORIA opera sobre los siguientes subencargados tecnológicos bajo
        canales cifrados TLS: <strong>Vercel</strong> (alojamiento web y funciones serverless),{' '}
        <strong>Neon / PostgreSQL</strong> (base de datos administrada con aislamiento por usuario),{' '}
        <strong>Google OAuth 2.0</strong> (inicio de sesión opcional), <strong>Google Gemini API</strong> (consultas
        opcionales al asistente IA), <strong>Resend</strong> (correo transaccional),{' '}
        <strong>Have I Been Pwned</strong> (verificación de claves filtradas mediante k-anonimato de 5 caracteres SHA-1,
        sin enviar contraseñas), <strong>Google Fonts</strong> (tipografías web),{' '}
        <strong>Google Play Billing y RevenueCat</strong> (procesamiento de compras y validación de suscripciones en
        la app Android) y <strong>Wompi</strong> (cuando se habiliten pagos web en Colombia/exterior). <em>[Revisión legal recomendada para contratos DPA y transferencias
        internacionales hacia EE. UU.]</em>
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">
        7. Derechos del Titular, Portabilidad y Eliminación de Cuenta
      </h3>
      <p>
        Tienes derecho a conocer, actualizar, rectificar, exportar una copia de tus datos personales en formato JSON y
        solicitar la eliminación permanente de tu cuenta en cualquier momento desde{' '}
        <strong>Mi Cuenta → Privacidad y Eliminación</strong> o desde nuestra guía pública en{' '}
        <a href="/eliminar-cuenta" className="font-semibold text-[#173B33] underline">
          /eliminar-cuenta
        </a>
        . Al cerrar sesión sin cambios pendientes, también se limpia la base local IndexedDB del usuario en el
        dispositivo. También puedes solicitar asistencia o ejercer tus derechos de Habeas Data al correo{' '}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold text-[#173B33] underline">
          {LEGAL_CONTACT_EMAIL}
        </a>
        .
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">8. Menores de Edad y Actualizaciones</h3>
      <p>
        MUUMORIA está diseñada para productores, administradores, veterinarios y personal agropecuario mayor de 18
        años. No recolectamos deliberadamente datos de menores de edad. Cualquier cambio sustancial a esta política será
        notificado dentro de la plataforma y requerirá nueva aceptación cuando la ley lo exija.
      </p>
    </section>
  </div>
);

export const TermsOfServiceBody: React.FC = () => (
  <div className="space-y-5 text-xs sm:text-[13px] text-[#35453E] leading-relaxed">
    <div className="rounded-xl border border-[#E8E0D0] bg-[#FAF6EF] p-3.5 text-[#173B33]">
      <strong className="font-bold">Condiciones Generales:</strong> Al crear una cuenta o utilizar MUUMORIA aceptas
      estos Términos y Condiciones de Servicio junto con nuestra Política de Privacidad.
    </div>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <FileText className="w-4 h-4 text-[#2F5D3A]" />
        <span>1. Objeto del Servicio y Funcionamiento Offline-First</span>
      </h3>
      <p>
        MUUMORIA es una plataforma web progresiva (PWA) de gestión ganadera para el control de inventario bovino,
        pesaje, producción de leche, reproducción, sanidad, praderas y finanzas. La aplicación funciona de manera local
        en el navegador del dispositivo (IndexedDB) y ofrece sincronización opcional en la nube para usuarios
        autenticados.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">2. Registro, Seguridad de Cuenta y Uso Aceptable</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>Debes proporcionar información veraz y mantener bajo resguardo tus credenciales de acceso.</li>
        <li>
          Está prohibido utilizar la plataforma para actividades ilícitas, intentar evadir controles de seguridad,
          realizar pruebas de intrusión no autorizadas, automatizar peticiones abusivas o interferir con el servicio de
          otros usuarios.
        </li>
        <li>
          Nos reservamos la facultad de suspender cuentas que comprometan la seguridad o estabilidad de la plataforma.
        </li>
      </ul>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33] flex items-center gap-1.5">
        <AlertCircle className="w-4 h-4 text-[#C4572D]" />
        <span>3. Aviso Zootécnico, Veterinario y de Inteligencia Artificial</span>
      </h3>
      <p>
        Las métricas, proyecciones de parto, alertas de secado, cálculos de rentabilidad y respuestas del asistente de
        inteligencia artificial tienen carácter exclusivamente informativo y de apoyo administrativo.{' '}
        <strong>No constituyen diagnóstico médico veterinario</strong> ni reemplazan la evaluación presencial de un
        médico veterinario o zootecnista certificado. El usuario es responsable de las decisiones clínicas y operativas
        sobre su hato.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">4. Propiedad Intelectual y Propiedad de los Datos</h3>
      <p>
        El código fuente, diseño, interfaz, logotipos y marca <strong>MUUMORIA</strong> son propiedad exclusiva de sus
        titulares. Todos los datos productivos, registros de animales e información financiera cargados por el usuario
        pertenecen exclusivamente al usuario o a su finca.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">5. Disponibilidad y Limitación de Responsabilidad</h3>
      <p>
        MUUMORIA se ofrece &ldquo;tal cual&rdquo; y &ldquo;según disponibilidad&rdquo;. Si utilizas la aplicación sin
        iniciar sesión o sin sincronización completada, los datos residen únicamente en tu navegador y pueden perderse
        si borras el almacenamiento del dispositivo. En la máxima medida permitida por la ley aplicable, MUUMORIA no
        será responsable por lucro cesante, pérdidas productivas indirectas o fallas derivadas de conectividad externa.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">6. Cancelación y Legislación Aplicable</h3>
      <p>
        Puedes dejar de usar el servicio y eliminar tu cuenta en cualquier momento desde{' '}
        <strong>Mi Cuenta → Privacidad y Eliminación</strong> o escribiendo a{' '}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold text-[#173B33] underline">
          {LEGAL_CONTACT_EMAIL}
        </a>
        . Estos términos se rigen por las leyes de la República de Colombia, sin perjuicio de las normas imperativas
        de protección al consumidor aplicables en Ecuador y Venezuela. <em>[Revisión legal recomendada.]</em>
      </p>
    </section>
  </div>
);

export const AccountDeletionGuideBody: React.FC = () => (
  <div className="space-y-5 text-xs sm:text-[13px] text-[#35453E] leading-relaxed">
    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-rose-900">
      <strong className="font-bold">Eliminación de cuenta y datos (Google Play / Ley 1581 / LOPDP):</strong> puedes
      eliminar permanentemente tu cuenta de MUUMORIA dentro de la aplicación o solicitarla por correo sin iniciar sesión.
    </div>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">Opción 1 — Eliminación inmediata dentro de la aplicación</h3>
      <ol className="list-decimal pl-5 space-y-1">
        <li>Inicia sesión en MUUMORIA desde la web o la aplicación móvil.</li>
        <li>Abre <strong>Mi Cuenta → Privacidad y Eliminación</strong>.</li>
        <li>(Opcional) Pulsa <strong>Exportar mis datos (JSON)</strong> para descargar una copia de respaldo.</li>
        <li>Ingresa tu contraseña actual (si usas correo y clave) y escribe <code>ELIMINAR MI CUENTA</code>.</li>
        <li>Pulsa <strong>Eliminar Cuenta Permanentemente</strong>.</li>
      </ol>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">Opción 2 — Solicitud externa (sin acceso a la aplicación)</h3>
      <p>
        Si ya desinstalaste la app o no puedes iniciar sesión, envía un correo a{' '}
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Solicitud%20de%20eliminaci%C3%B3n%20de%20cuenta%20MUUMORIA`} className="font-semibold text-[#173B33] underline">
          {LEGAL_CONTACT_EMAIL}
        </a>{' '}
        desde la dirección asociada a tu cuenta indicando el asunto <strong>&ldquo;Eliminación de cuenta MUUMORIA&rdquo;</strong>.
        Atenderemos la verificación de titularidad y borrado en un plazo máximo de <strong>15 días hábiles</strong>.
      </p>
    </section>

    <section className="space-y-1.5">
      <h3 className="text-sm font-bold text-[#173B33]">Qué datos se eliminan y cuáles se conservan</h3>
      <ul className="list-disc pl-5 space-y-1">
        <li>
          <strong>Se eliminan de forma irreversible:</strong> credenciales e identidades vinculadas, códigos de
          recuperación MFA, sesiones activas, tokens, membresías, suscripción, invitaciones creadas, datos locales en el
          dispositivo y fincas/registros donde seas el único titular activo.
        </li>
        <li>
          <strong>Se anonimizan:</strong> tu perfil de usuario (<code>Usuario Eliminado</code>) y tus nombres en registros
          de auditoría compartidos con otros miembros activos de una finca.
        </li>
        <li>
          <strong>Retención limitada por seguridad/ley:</strong> eventos de auditoría técnica sin datos personales
          directos y registros contables obligatorios cuando exista obligación tributaria aplicable.{' '}
          <em>[Revisión legal recomendada.]</em>
        </li>
      </ul>
    </section>
  </div>
);
