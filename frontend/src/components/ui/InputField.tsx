import React from 'react';

export interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  rightAdornment?: React.ReactNode;
}

export const InputField: React.FC<InputFieldProps> = ({
  id,
  label,
  error,
  hint,
  rightAdornment,
  className = '',
  ...rest
}) => {
  return (
    <div className="flex w-full flex-col">
      <label htmlFor={id} className="mb-[7px] text-[12.5px] font-medium text-slate-700">
        {label}
      </label>
      <div className="relative flex w-full items-center">
        <input
          id={id}
          aria-invalid={Boolean(error)}
          className={[
            'h-[46px] w-full rounded-[10px] border bg-white px-3.5 font-[inherit] text-[13.5px] text-slate-900 transition-all placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:shadow-[0_0_0_3px_rgba(13,148,136,0.12)]',
            rightAdornment ? 'pr-11' : '',
            error ? 'border-red-600' : 'border-slate-300',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
        {rightAdornment && (
          <div className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center">
            {rightAdornment}
          </div>
        )}
      </div>
      {error && <span className="mt-[5px] text-[11.5px] font-medium text-red-600">{error}</span>}
      {hint && <p className="mt-2 text-[11.5px] leading-[1.4] text-slate-500">{hint}</p>}
    </div>
  );
};
