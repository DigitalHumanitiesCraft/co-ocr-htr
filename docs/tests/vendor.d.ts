// Surface used by the exporter and the checks that read the downloaded ZIP.
interface ZipEntry {
    name: string;
    dir: boolean;
    async(type: 'string'): Promise<string>;
}

interface ZipArchive {
    files: Record<string, ZipEntry>;
    file(name: string): ZipEntry | null;
    file(name: string, content: string): ZipArchive;
    folder(name: string): ZipArchive;
    generateAsync(options: { type: 'blob' }): Promise<Blob>;
}

interface Window {
    JSZip: {
        new (): ZipArchive;
        loadAsync(data: Blob): Promise<ZipArchive>;
    };
}
