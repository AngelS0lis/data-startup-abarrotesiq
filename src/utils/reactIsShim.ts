import React from 'react';

export function isFragment(object: any): boolean {
  return Boolean(object && object.type === React.Fragment);
}

export default { isFragment };
