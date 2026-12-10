
"use client";

import { useState, useEffect, useCallback, ChangeEvent } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { ref, uploadBytes, listAll, getDownloadURL, deleteObject, type StorageReference } from 'firebase/storage';
import { storage, db } from '@/lib/firebase/client';
import { addDoc, collection, doc, getDoc, increment, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Upload, Trash2, Download, Copy, Loader2, File as FileIcon, AlertTriangle, Folder, FolderUp } from 'lucide-react';
import { format } from 'date-fns';
import type { UserProfile } from '@/types/user';

type FileMetadata = {
  ref: StorageReference;
  name: string;
  url: string;
  isImage: boolean;
};

type FolderMetadata = {
    ref: StorageReference;
    name: string; // This will now be displayName
    uid: string; // We'll store the UID separately
};

export default function StorageManagerPage() {
  const { role, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [folders, setFolders] = useState<FolderMetadata[]>([]);
  const [currentPath, setCurrentPath] = useState('files');
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<'auto' | 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo'>('auto');
  const [error, setError] = useState<string | null>(null);

  const detectUploadCategory = (fileName: string): 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo' => {
    const lower = fileName.toLowerCase();
    // Check brisevi & HP before PAPA so files like "cervikalni_bris.pdf" or "cervikalni_polip_hp.pdf" never misclassify as PAPA
    if (/bris|pcr|mikro|hlamid|chlam|mikoplaz|myco|ureaplaz|hpv|bakter|kandid|sekret/.test(lower)) return 'brisevi';
    if (/\bhp\b|hp[\s_.-]|patohis|biops|histolog/.test(lower)) return 'hp';
    if (/papa|pap[\s_.-]|citolog/.test(lower)) return 'papa';
    if (/ultrazvuk|uz[\s_.-]|4d|3d|folikul|sonograf/.test(lower)) return 'ultrazvuk';
    return 'ostalo';
  };

  // Detect if currentPath points to a specific patient folder: files/{uid}
  const pathSegments = currentPath.split('/').filter(Boolean);
  const targetPatientUid = pathSegments.length === 2 && pathSegments[0] === 'files' ? pathSegments[1] : null;

  const fetchItems = useCallback(async (path: string) => {
    setIsLoading(true);
    setError(null);
    setFiles([]);
    setFolders([]);
    try {
      const storageRef = ref(storage, path);
      const res = await listAll(storageRef);
      
      const folderPromises = res.prefixes.map(async (folderRef) => {
        const uid = folderRef.name;
        try {
            const userDocRef = doc(db, 'users', uid);
            const userDocSnap = await getDoc(userDocRef);
            if (userDocSnap.exists()) {
                const profile = userDocSnap.data() as UserProfile;
                return { ref: folderRef, name: profile.displayName || `Korisnik bez imena (${uid.substring(0,5)}...)`, uid: uid };
            }
        } catch (e) {
            console.error(`Failed to fetch user for UID ${uid}`, e);
        }
        // Fallback if user not found
        return { ref: folderRef, name: `Nepoznat korisnik (${uid.substring(0,5)}...)`, uid: uid };
      });

      const filePromises = res.items.map(async (itemRef) => {
        const url = await getDownloadURL(itemRef);
        const name = itemRef.name.toLowerCase();
        const isImage = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].some(ext => name.endsWith(ext));
        return { ref: itemRef, name: itemRef.name, url, isImage };
      });
      
      const [fetchedFolders, fetchedFiles] = await Promise.all([
          Promise.all(folderPromises),
          Promise.all(filePromises)
      ]);
      
      // Sort folders by name
      fetchedFolders.sort((a, b) => a.name.localeCompare(b.name));

      setFolders(fetchedFolders);
      setFiles(fetchedFiles);
    } catch (err: any) {
      console.error("Error fetching items:", err);
      if (err.code === 'storage/object-not-found' || err.code === 'storage/unauthorized') {
          setError("Došlo je do greške sa dozvolama. Proverite da li ste podesili CORS pravila za Vaš Storage bucket.");
      } else {
          setError(`Došlo je do greške: ${err.message}`);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === 'admin') {
      fetchItems(currentPath);
    }
  }, [role, currentPath, fetchItems]);


  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const resolvedCategory =
        uploadCategory === 'auto' ? detectUploadCategory(file.name) : uploadCategory;
      const filePath = `${currentPath}/${file.name}`;
      const storageRef = ref(storage, filePath);
      await uploadBytes(storageRef, file, {
        customMetadata: {
          category: resolvedCategory,
        },
      });

      let extraNote = filePath;

      // Auto-verify patient (Option 3), update lastPapaDate ONLY when category is PAPA, and create new_result notification
      if (targetPatientUid) {
        try {
          const userDocRef = doc(db, 'users', targetPatientUid);
          const userSnap = await getDoc(userDocRef);
          if (userSnap.exists()) {
            const profile = userSnap.data() as UserProfile;
            const updates: Record<string, any> = {
              lastResultUploadedAt: serverTimestamp(),
              unreadNotifications: increment(1),
            };
            if (profile.role !== 'admin') {
              updates.role = 'verified';
              updates.verificationRequested = false;
            }
            const isPapaFile = resolvedCategory === 'papa';
            if (isPapaFile) {
              updates.lastPapaDate = Timestamp.now();
            }
            await updateDoc(userDocRef, updates);

            await addDoc(collection(db, 'users', targetPatientUid, 'notifications'), {
              userId: targetPatientUid,
              type: 'new_result',
              text: `Stigao je novi nalaz (${file.name}). Možete ga otvoriti u sekciji Moji nalazi.`,
              link: '/my-profile/results',
              createdAt: new Date().toISOString(),
              read: false,
            });

            extraNote = isPapaFile
              ? 'Pacijentkinja je automatski verifikovana, obaveštena i ažuriran je datum PAPA testa.'
              : 'Pacijentkinja je automatski verifikovana i obaveštena o novom nalazu.';
          }
        } catch (syncErr) {
          console.error('Post-upload patient sync warning:', syncErr);
        }
      }

      toast({ title: 'Fajl uspešno otpremljen!', description: extraNote });
      fetchItems(currentPath); 
    } catch (err: any) {
      console.error("Error uploading file:", err);
      toast({ variant: 'destructive', title: 'Greška pri otpremanju', description: err.message });
    } finally {
      setIsUploading(false);
      setUploadCategory('auto');
      e.target.value = ''; // Reset input
    }
  };

  const handleDelete = async (fileRef: StorageReference) => {
    try {
      await deleteObject(fileRef);
      toast({ title: 'Fajl uspešno obrisan!' });
      fetchItems(currentPath);
    } catch (err: any) {
      console.error("Error deleting file:", err);
      toast({ variant: 'destructive', title: 'Greška pri brisanju', description: err.message });
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: 'URL kopiran!' });
  };

  const handleFolderClick = (path: string) => {
      setUploadCategory('auto');
      setCurrentPath(path);
  }

  const handleNavigateUp = () => {
      const pathSegments = currentPath.split('/').filter(Boolean);
      if (pathSegments.length > 1) {
          pathSegments.pop();
          setCurrentPath(pathSegments.join('/'));
      } else {
          setCurrentPath('files'); // Vraćamo se u `files` folder, ne u root
      }
  }
  
  if (authLoading) return <Skeleton className="w-full h-96" />;

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="space-y-0.5">
        <h2 className="text-2xl font-bold tracking-tight">Storage Manager</h2>
        <p className="text-muted-foreground">Trenutna putanja: <code className="bg-muted px-1.5 py-0.5 rounded">{currentPath}</code></p>
      </div>
      <Separator className="my-6" />
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>
        <div className="flex-1 lg:max-w-4xl">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Fajlovi i Folderi</CardTitle>
                <CardDescription>
                  {targetPatientUid
                    ? 'Otpremanje nalaza automatski verifikuje pacijentkinju i šalje joj obaveštenje.'
                    : 'Sadržaj unutar trenutne putanje.'}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {targetPatientUid && (
                  <Select
                    value={uploadCategory}
                    onValueChange={(v) => setUploadCategory(v as any)}
                  >
                    <SelectTrigger className="w-[185px] h-10">
                      <SelectValue placeholder="Tip nalaza" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Automatski (po nazivu)</SelectItem>
                      <SelectItem value="papa">PAPA test</SelectItem>
                      <SelectItem value="ultrazvuk">Ultrazvuk</SelectItem>
                      <SelectItem value="brisevi">Brisevi / PCR</SelectItem>
                      <SelectItem value="hp">HP nalaz</SelectItem>
                      <SelectItem value="ostalo">Opšti nalaz</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                <Button asChild>
                  <label htmlFor="file-upload" className="cursor-pointer">
                    {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                    {isUploading ? 'Slanje...' : 'Pošalji Fajl'}
                    <Input id="file-upload" type="file" className="sr-only" onChange={handleFileChange} disabled={isUploading} />
                  </label>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : error ? (
                <div className="text-destructive p-4 border border-destructive/50 rounded-md flex items-start gap-4">
                  <AlertTriangle className="h-5 w-5 mt-0.5"/>
                  <div>
                    <h4 className="font-semibold">Greška pri učitavanju</h4>
                    <p className="text-sm">{error}</p>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tip</TableHead>
                        <TableHead>Naziv</TableHead>
                        <TableHead className="text-right">Akcije</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {currentPath !== 'files' && (
                        <TableRow key="navigate-up" onClick={handleNavigateUp} className="cursor-pointer hover:bg-muted/50">
                            <TableCell><FolderUp className="h-8 w-8 text-muted-foreground"/></TableCell>
                            <TableCell colSpan={2} className="font-medium">... (Nazad)</TableCell>
                        </TableRow>
                      )}
                      {folders.map((folder) => (
                        <TableRow key={folder.uid} onClick={() => handleFolderClick(folder.ref.fullPath)} className="cursor-pointer hover:bg-muted/50">
                          <TableCell>
                            <Folder className="h-8 w-8 text-muted-foreground"/>
                          </TableCell>
                          <TableCell className="font-medium">{folder.name}</TableCell>
                          <TableCell className="text-right space-x-2"></TableCell>
                        </TableRow>
                      ))}
                      {files.map((file) => (
                        <TableRow key={file.name}>
                          <TableCell className="w-14 shrink-0">
                            {file.isImage ? <img src={file.url} alt={file.name} className="h-10 w-10 object-cover rounded-md bg-muted" /> : <FileIcon className="h-8 w-8 text-muted-foreground"/>}
                          </TableCell>
                          <TableCell className="font-medium max-w-[160px] sm:max-w-[300px] md:max-w-[380px]">
                            <span className="block truncate" title={file.name}>{file.name}</span>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button variant="ghost" size="icon" onClick={() => copyToClipboard(file.url)} title="Kopiraj link">
                                <Copy className="h-4 w-4" />
                              </Button>
                              <a href={file.url} target="_blank" rel="noopener noreferrer" title="Preuzmi">
                                <Button variant="ghost" size="icon">
                                  <Download className="h-4 w-4" />
                                </Button>
                              </a>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" title="Obriši">
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Da li ste sigurni?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Ova akcija se ne može opozvati. Fajl će biti trajno obrisan.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Otkaži</AlertDialogCancel>
                                    <AlertDialogAction onClick={() => handleDelete(file.ref)}>Obriši</AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                       {folders.length === 0 && files.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center text-muted-foreground h-24">
                              Ovaj folder je prazan.
                            </TableCell>
                          </TableRow>
                        )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
