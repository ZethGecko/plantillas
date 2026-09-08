/**
 * toast.js — Sistema de notificaciones elegante para el Sistema OGTI
 * Reemplaza los alert() nativos con toasts animados y modales de confirmación.
 */

(function () {
    'use strict';

    // Crear contenedor de toasts si no existe
    let toastContainer = null;

    function getContainer() {
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.id = 'toast-container';
            document.body.appendChild(toastContainer);
        }
        return toastContainer;
    }

    /**
     * Muestra una notificación toast
     * @param {string} message - Mensaje a mostrar
     * @param {string} type - Tipo: 'success', 'error', 'warning', 'info'
     * @param {number} duration - Duración en ms (default: 4000)
     */
    window.showToast = function (message, type = 'info', duration = 4000) {
        const container = getContainer();

        const icons = {
            success: '✅',
            error: '❌',
            warning: '⚠️',
            info: 'ℹ️'
        };

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.innerHTML = `
            <div class="toast-icon">${icons[type] || icons.info}</div>
            <div class="toast-content">
                <p class="toast-message">${message}</p>
            </div>
            <button class="toast-close" onclick="this.closest('.toast').remove()">&times;</button>
            <div class="toast-progress"><div class="toast-progress-bar"></div></div>
        `;

        container.appendChild(toast);

        // Trigger animation
        requestAnimationFrame(() => {
            toast.classList.add('toast-show');
        });

        // Start progress bar
        const progressBar = toast.querySelector('.toast-progress-bar');
        if (progressBar) {
            progressBar.style.transition = `width ${duration}ms linear`;
            requestAnimationFrame(() => {
                progressBar.style.width = '0%';
            });
        }

        // Auto-remove
        const autoRemove = setTimeout(() => {
            dismissToast(toast);
        }, duration);

        // Click to dismiss early
        toast.addEventListener('click', (e) => {
            if (e.target.closest('.toast-close')) return;
            clearTimeout(autoRemove);
            dismissToast(toast);
        });
    };

    function dismissToast(toast) {
        toast.classList.add('toast-hide');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }

    /**
     * Modal de confirmación estilizado (reemplaza confirm())
     * @param {string} title - Título del modal
     * @param {string} message - Mensaje descriptivo
     * @param {object} options - Opciones: { confirmText, cancelText, type, onConfirm, onCancel }
     * @returns {Promise<boolean>}
     */
    window.showConfirm = function (title, message, options = {}) {
        return new Promise((resolve) => {
            const {
                confirmText = 'Confirmar',
                cancelText = 'Cancelar',
                type = 'warning', // 'warning', 'danger', 'info'
                icon = null,
            } = options;

            const icons = {
                warning: '⚠️',
                danger: '🗑️',
                info: 'ℹ️',
                success: '✅'
            };

            const overlay = document.createElement('div');
            overlay.className = 'confirm-overlay';
            overlay.innerHTML = `
                <div class="confirm-dialog confirm-${type}">
                    <div class="confirm-icon">${icon || icons[type] || icons.warning}</div>
                    <h3 class="confirm-title">${title}</h3>
                    <p class="confirm-message">${message}</p>
                    <div class="confirm-actions">
                        <button class="btn btn-secondary confirm-cancel">${cancelText}</button>
                        <button class="btn confirm-ok btn-confirm-${type}">${confirmText}</button>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);
            requestAnimationFrame(() => overlay.classList.add('confirm-show'));

            const cleanup = (result) => {
                overlay.classList.add('confirm-closing');
                overlay.addEventListener('animationend', () => overlay.remove(), { once: true });
                setTimeout(() => overlay.remove(), 400); // fallback
                resolve(result);
            };

            overlay.querySelector('.confirm-cancel').addEventListener('click', () => cleanup(false));
            overlay.querySelector('.confirm-ok').addEventListener('click', () => cleanup(true));
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) cleanup(false);
            });

            // Focus the confirm button
            setTimeout(() => overlay.querySelector('.confirm-ok').focus(), 100);
        });
    };

})();
