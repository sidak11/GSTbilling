const ModulePlaceholderPage = ({ title, description }) => {
  return (
    <section className="card">
      <h2>{title}</h2>
      <p className="muted-text">{description}</p>
    </section>
  );
};

export default ModulePlaceholderPage;
