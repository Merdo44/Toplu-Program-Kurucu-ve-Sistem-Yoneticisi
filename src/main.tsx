import { version } from '../package.json';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

document.title = 'System Manager Pro v' + version;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
