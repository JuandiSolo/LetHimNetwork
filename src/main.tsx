/**
 * Application entry point.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './ui/App';
import { applyTheme } from './ui/theme';
import './styles.css';
import './ui/screens.css';

applyTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);