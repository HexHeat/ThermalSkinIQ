const container = document.getElementById('heater-viewer');
const canvasHost = document.getElementById('heater-canvas');
const poster = document.getElementById('heater-poster');
const status = document.getElementById('heater-viewer-status');
const buttons = document.getElementById('heater-viewer-controls');

async function loadViewer() {
    status.textContent = 'Loading interactive heater model…';
    try {
        const [THREE, { OrbitControls }, { ThreeMFLoader }] = await Promise.all([
            import('three'),
            import('three/addons/controls/OrbitControls.js'),
            import('three/addons/loaders/3MFLoader.js'),
        ]);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        canvasHost.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100000);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2));
        for (const [x, y, z] of [[1, 2, 1], [-1, 1, -1]]) {
            const light = new THREE.DirectionalLight(0xffffff, 2);
            light.position.set(x, y, z);
            scene.add(light);
        }
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enablePan = false;
        controls.enableZoom = true;
        controls.enableDamping = false;
        renderer.domElement.style.touchAction = 'none';

        const manager = new THREE.LoadingManager();
        const model = await new Promise((resolve, reject) => {
            let loadedModel;
            manager.onLoad = () => resolve(loadedModel);
            manager.onError = (url) => reject(new Error(`Could not load model resource: ${url}`));
            new ThreeMFLoader(manager).load('assets/heater-interactive.3mf',
                (object) => { loadedModel = object; }, undefined, reject);
        });
        if (!model) throw new Error('The model did not contain a usable scene.');
        model.traverse((object) => {
            if (!object.isMesh) return;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) {
                if (material.opacity < 1) {
                    material.transparent = true;
                    material.depthWrite = false;
                }
            }
        });
        model.rotation.x = -Math.PI / 2;
        scene.add(model);
        const bounds = new THREE.Box3().setFromObject(model, true);
        const sphere = bounds.getBoundingSphere(new THREE.Sphere());
        if (bounds.isEmpty() || !Number.isFinite(sphere.radius) || sphere.radius <= 0) {
            throw new Error('The model has invalid dimensions.');
        }
        controls.target.copy(sphere.center);
        const aspect = container.clientWidth / container.clientHeight;
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
        const fitHalfFov = Math.atan(Math.tan(halfFov) * Math.min(aspect, 1));
        const distance = sphere.radius / Math.sin(fitHalfFov) * 1.15;
        camera.position.copy(sphere.center).add(new THREE.Vector3(1, 0.85, 1).normalize().multiplyScalar(distance));
        camera.near = sphere.radius * 0.05;
        camera.far = sphere.radius * 14;
        controls.minDistance = sphere.radius * 1.1;
        controls.maxDistance = sphere.radius * 12;
        camera.updateProjectionMatrix();
        controls.update();
        controls.saveState();

        function render() {
            const width = container.clientWidth;
            const height = container.clientHeight;
            if (!width || !height) return;
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            renderer.setSize(width, height);
            renderer.render(scene, camera);
        }
        controls.addEventListener('change', render);
        window.addEventListener('resize', render);
        buttons.addEventListener('click', (event) => {
            const action = event.target.closest('button')?.dataset.heaterAction;
            if (!action) return;
            if (action === 'reset') {
                controls.reset();
            } else if (action === 'left' || action === 'right') {
                const offset = camera.position.clone().sub(controls.target);
                offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), action === 'left' ? 0.35 : -0.35);
                camera.position.copy(controls.target).add(offset);
                controls.update();
            } else {
                const offset = camera.position.clone().sub(controls.target);
                const scale = action === 'in' ? 0.8 : 1.25;
                offset.setLength(THREE.MathUtils.clamp(offset.length() * scale, controls.minDistance, controls.maxDistance));
                camera.position.copy(controls.target).add(offset);
                controls.update();
            }
            render();
        });
        canvasHost.hidden = false;
        poster.hidden = true;
        buttons.hidden = false;
        status.textContent = 'Drag to rotate. Pinch or use the buttons to zoom.';
        render();
    } catch (error) {
        console.error('Interactive heater model failed to load:', error);
        canvasHost.hidden = true;
        poster.hidden = false;
        status.textContent = 'The interactive model could not load. The heater image is shown instead.';
    }
}

if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            loadViewer();
        }
    }, { rootMargin: '200px' });
    observer.observe(container);
} else {
    loadViewer();
}
