// "🖨 Print" on a staff page: the printouts for this case. Each opens in a new tab with the print dialog ready.
export default function PrintMenu({ items }: { items: { href: string; label: string }[] }) {
  if (!items.length) return null;
  if (items.length === 1) return <a className="ui-button secondary" href={`${items[0].href}?auto=1`} target="_blank" rel="noopener">🖨 {items[0].label}</a>;
  return <details className="print-menu">
    <summary className="ui-button secondary">🖨 Print</summary>
    <ul>{items.map(item => <li key={item.href}><a href={`${item.href}?auto=1`} target="_blank" rel="noopener">{item.label}</a></li>)}</ul>
  </details>;
}
