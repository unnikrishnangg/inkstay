import { Icon } from './Icon';

/** How to verify the privacy promise without trusting us. */
export function CheckItYourself() {
  return (
    <section id="check" className="check" aria-labelledby="check-title" tabIndex={-1}>
      <div className="check__intro">
        <Icon name="shield" size={28} className="check__mark" />
        <h2 id="check-title" className="check__title">
          Don’t take our word for it
        </h2>
        <p className="check__lede">
          Most online PDF tools upload your file to their servers. Inkstay has no server to upload
          to. You can check this yourself in about a minute:
        </p>
      </div>
      <ol className="check__steps">
        <li>Open your browser’s developer tools and go to the Network tab.</li>
        <li>Drop a PDF on this page.</li>
        <li>
          Look through the requests. None of them carries your file, and none goes to another site.
        </li>
      </ol>
      <p className="check__note">
        The page also sets a Content Security Policy that stops it from contacting any other site,
        so even a faulty component couldn’t send your file away.
      </p>
    </section>
  );
}
