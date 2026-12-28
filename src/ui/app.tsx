import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';

import { PreviewPage } from './routes/release/preview-page';
import { SharedPage } from './routes/release/shared-page';
import { SearchPage } from './routes/search/search-page';

// Results don't change while someone looks at them.
const swr = { revalidateOnFocus: false, revalidateOnReconnect: false };

/** The SPA: search at `/`, a preview at `/new`, and shared pages. */
export function App() {
  return (
    <SWRConfig value={swr}>
      <BrowserRouter>
        <Routes>
          <Route index element={<SearchPage />} />
          <Route path="new" element={<PreviewPage />} />
          <Route path=":shareId" element={<SharedPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </SWRConfig>
  );
}
