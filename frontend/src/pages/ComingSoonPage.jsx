// Stand-in for signed-in screens owned by other stories (checklist #17, Ask #57, onboarding #13).
export default function ComingSoonPage({ title, description }) {
  return (
    <>
      <h1 className="screen__title">{title}</h1>
      <p className="screen__text screen__text--muted">{description}</p>
    </>
  );
}
