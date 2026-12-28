import React from "react";
import "../styles/contact.css";

const contactCopy = {
  es: {
    label: "// CONTACTO",
    title: "Hablemos",
    subtitle:
      "Estoy disponible para nuevas oportunidades. ¿Tenés un proyecto en mente o querés conocer más sobre mi trabajo?",
    whatsapp: "Escribime por WhatsApp",
    email: "Enviar email",
    linkedin: "LinkedIn",
    github: "Ver mi GitHub",
    siteLinksLabel: "Información del sitio",
    siteLinks: [
      ["/about/", "Sobre mí"],
      ["/contact/", "Contacto"],
      ["/privacy/", "Privacidad y cookies"],
      ["/terms/", "Términos de uso"],
      ["/mcp-info/", "MCP"],
    ],
    footer: "Mauro Trejo · Senior Full Stack Developer · Argentina",
  },
  en: {
    label: "// CONTACT",
    title: "Let's talk",
    subtitle:
      "I'm open to new opportunities. Have a project in mind or want to learn more about my work?",
    whatsapp: "Message me on WhatsApp",
    email: "Send email",
    linkedin: "LinkedIn",
    github: "View my GitHub",
    siteLinksLabel: "Site information",
    siteLinks: [
      ["/about/#english", "About"],
      ["/contact/#english", "Contact"],
      ["/privacy/#english", "Privacy and cookies"],
      ["/terms/#english", "Terms of use"],
      ["/mcp-info/", "MCP"],
    ],
    footer: "Mauro Trejo · Senior Full Stack Developer · Argentina",
  },
};

const Contact = ({ language = "es" }) => {
  const copy = contactCopy[language] || contactCopy.es;

  return (
    <div className="container contact">
      <p className="section-label reveal">{copy.label}</p>
      <h2 className="section-title reveal" data-delay="1">{copy.title}</h2>
      <p className="contact__subtitle reveal" data-delay="2">{copy.subtitle}</p>
      <div className="contact__actions reveal" data-delay="3">
        <a
          href="https://wa.me/543814767206"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--primary"
        >
          {copy.whatsapp}
        </a>
        <a href="mailto:maurocrsiete@gmail.com" className="btn btn--secondary">
          {copy.email}
        </a>
        <a
          href="https://www.linkedin.com/in/mauro-trejo-98968b1ab/"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--secondary"
        >
          {copy.linkedin}
        </a>
        <a
          href="https://github.com/Mauro3jo"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--secondary"
        >
          {copy.github}
        </a>
      </div>
      <nav className="contact__site-links" aria-label={copy.siteLinksLabel}>
        {copy.siteLinks.map(([href, label]) => (
          <a key={href} href={href}>{label}</a>
        ))}
      </nav>
      <p className="contact__footer">{copy.footer}</p>
    </div>
  );
};

export default Contact;
