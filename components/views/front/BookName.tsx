import React from 'react';

/**
 * The book's own name as the title page and the library's running head set it: "Realm" in
 * ink, "Weaver" in the rubric. To a screen reader it is the one word "RealmWeaver".
 */
export const BookName: React.FC = () => (
  <>
    Realm<span className="text-rw-rubric">Weaver</span>
  </>
);
