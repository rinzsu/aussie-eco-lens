export default function Footer({ className = '' }) {
  return (
    <footer
      className={`w-full py-12 px-6 ${className}`}
      style={{ backgroundColor: '#26170c', color: '#ffffff' }}
    >
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8" style={{ maxWidth: 1280, margin: '0 auto' }}>
        <div className="flex flex-col gap-2">
          <h5 style={{ fontFamily: 'Epilogue', fontWeight: 700, fontSize: 18, margin: 0 }}>AussieEcoLens</h5>
          <p style={{ fontSize: 16, opacity: 0.7, margin: 0 }}>
            Empowering conservation through community-driven data science.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          {['Privacy Policy', 'Scientific Standards', 'Contact Support'].map(link => (
            <a
              key={link}
              href="#"
              style={{ fontSize: 12, fontWeight: 600, color: '#ffffff', opacity: 0.8, textDecoration: 'none' }}
              onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.textDecoration = 'underline'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity = '0.8'; e.currentTarget.style.textDecoration = 'none'; }}
            >
              {link}
            </a>
          ))}
        </div>
      </div>
      <div
        className="mt-8 pt-8 text-center md:text-left"
        style={{ maxWidth: 1280, margin: '32px auto 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}
      >
        <p style={{ fontSize: 12, fontWeight: 600, opacity: 0.5, margin: 0 }}>
          © 2024 AussieEcoLens. All rights reserved. Supporting Australian Biodiversity.
        </p>
      </div>
    </footer>
  );
}
