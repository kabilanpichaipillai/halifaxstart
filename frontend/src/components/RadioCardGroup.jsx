/** One-choice list drawn as tappable cards (school, international student). */
export default function RadioCardGroup({ name, labelledBy, options, value, onChange }) {
  return (
    <div className="option-cards" role="radiogroup" aria-labelledby={labelledBy}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={checked ? 'option-card option-card--selected' : 'option-card'}
          >
            <input
              type="radio"
              className="option-card__input"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
