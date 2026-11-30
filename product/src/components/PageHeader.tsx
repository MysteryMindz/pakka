import Link from 'next/link';

/**
 * The top of a signed-in page: where you are (a short trail back), the page title, one line on what the page is for,
 * and the page's own actions on the right. Kept small so the work, not the heading, fills the screen.
 */
export default function PageHeader({ trail = [], eyebrow, title, lead, actions, className }: {
  trail?: { href: string; label: string }[];
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  lead?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return <div className={`page-head${className ? ` ${className}` : ''}`}>
    <div className="page-head-text">
      {trail.length > 0 && <nav className="page-trail" aria-label="Breadcrumb"><ol>
        {trail.map(item => <li key={item.href}><Link href={item.href}>{item.label}</Link></li>)}
      </ol></nav>}
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1 className="page-title">{title}</h1>
      {lead && <p className="page-lead">{lead}</p>}
    </div>
    {actions && <div className="page-actions">{actions}</div>}
  </div>;
}
