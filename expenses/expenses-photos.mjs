export const MAX_PHOTOS = 5;
const MAX_BYTES = 900000;
let database;

function openDatabase() {
    if (!database) database = new Promise((resolve, reject) => {
        const request = indexedDB.open('us-travel-expense-photos-v1', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('다른 가계부 창을 닫고 다시 시도해 주세요.'));
    }).catch(error => { database = null; throw error; });
    return database;
}

// Keep images out of localStorage and Firestore's expense documents. A failed
// transaction leaves the previous photos intact, including on quota errors.
export async function readPhotos(expenseId) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('photos', 'readonly');
        const request = transaction.objectStore('photos').get(expenseId);
        transaction.oncomplete = () => resolve(request.result || []);
        transaction.onabort = () => reject(transaction.error || new Error('사진을 불러오지 못했어요.'));
    });
}

export async function writePhotos(expenseId, photos) {
    if (!Array.isArray(photos) || photos.length > MAX_PHOTOS) throw new Error(`사진은 최대 ${MAX_PHOTOS}장까지 추가할 수 있어요.`);
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('photos', 'readwrite');
        const store = transaction.objectStore('photos');
        if (photos.length) store.put(photos, expenseId);
        else store.delete(expenseId);
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error || new Error('사진을 저장하지 못했어요.'));
    });
}

export async function preparePhoto(file) {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('사진 파일을 선택해 주세요 (JPG, PNG, WebP 등).');
    if (file.size > 25 * 1024 * 1024) throw new Error('원본 사진은 한 장당 25MB 이하로 선택해 주세요.');
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error('이 사진을 열 수 없어요. JPG 또는 PNG 사진으로 다시 선택해 주세요.'));
            image.src = url;
        });
        const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('사진을 처리할 수 없어요. 브라우저를 다시 열어 주세요.');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [.84, .7, .55, .4]) {
            const data = canvas.toDataURL('image/jpeg', quality);
            if (data.length <= MAX_BYTES * 4 / 3) return { id: crypto.randomUUID(), name: file.name.slice(0, 160), data };
        }
        throw new Error('사진 용량이 너무 커요. 더 작은 사진으로 다시 선택해 주세요.');
    } finally { URL.revokeObjectURL(url); }
}
