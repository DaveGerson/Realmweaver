import React from 'react';
import { Button } from './Button';
import { TextButton } from './page';

/** The page a part stands on: the laptop's form, or the paper and ink of the page a phone or tablet shows. */
export type PanelLook = 'form' | 'page';

interface PanelButtonProps extends React.ComponentPropsWithRef<'button'> {
  look: PanelLook;
  variant: 'primary' | 'secondary' | 'ghost';
  children: React.ReactNode;
}

/** A small action in a part that both pages show. On the paper it is words alone, so leave an icon out there. */
export const PanelButton: React.FC<PanelButtonProps> = ({ look, variant, ...button }) => (look === 'page'
  ? <TextButton underline tone={variant === 'primary' ? 'ink' : 'soft'} {...button} />
  : <Button type="button" variant={variant} size="sm" {...button} />);
