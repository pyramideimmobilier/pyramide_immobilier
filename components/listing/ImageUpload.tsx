"use client";

import { pluralize } from "@/lib/pluralize";

import { useCallback, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone"; // npm install react-dropzone
import { ImagePlus, Trash2, Eye, EyeOff, GripVertical } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import JSZip from "jszip";
import imageCompression from "browser-image-compression";
import { toast } from "sonner";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface ImageData {
  url: string;
  isPublic: boolean;
}

interface ImageUploadProps {
  value?: ImageData[]; // Current image objects
  onChange: (value: ImageData[]) => void; // Function to update form
  onRemove: (url: string) => void; // Function to remove image
  folder?: string; // Cloudinary upload folder
}

interface SortableImageProps {
  image: ImageData;
  index: number;
  onRemove: (url: string) => void;
  onToggleVisibility: (url: string) => void;
}

const HEIC_MIME_TYPES = new Set(["image/heic", "image/heif"]);
const HEIC_FILE_EXTENSION = /\.(heic|heif)$/i;

async function convertHeicToJpeg(file: File): Promise<File> {
  if (!HEIC_MIME_TYPES.has(file.type.toLowerCase()) && !HEIC_FILE_EXTENSION.test(file.name)) {
    return file;
  }

  const { default: heic2any } = await import("heic2any");
  const result = await heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.92,
  });
  const jpegBlob = Array.isArray(result) ? result[0] : result;
  const jpegName = file.name.replace(HEIC_FILE_EXTENSION, ".jpg");

  return new File([jpegBlob], jpegName, {
    type: "image/jpeg",
    lastModified: file.lastModified,
  });
}

function SortableImage({
  image,
  index,
  onRemove,
  onToggleVisibility,
}: SortableImageProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: image.url });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="relative w-[200px] h-[200px] rounded-md overflow-hidden border"
    >
      {index === 0 && (
        <Badge
          variant="default"
          className="absolute z-10 bottom-2 left-2 bg-amber-500 text-white border-0 text-xs"
        >
          Principale
        </Badge>
      )}
      <Badge
        variant={image.isPublic ? "default" : "secondary"}
        className="absolute z-10 top-2 left-2"
      >
        {image.isPublic ? "Public" : "Interne"}
      </Badge>
      {/* Drag handle */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="absolute z-10 top-2 left-[72px] size-8 flex items-center justify-center rounded bg-white/90 hover:bg-white cursor-grab active:cursor-grabbing"
        aria-label="Réordonner l'image"
        title="Glisser pour réordonner"
      >
        <GripVertical className="h-4 w-4 text-gray-600" />
      </button>
      <Button
        type="button"
        onClick={() => onToggleVisibility(image.url)}
        variant="outline"
        size="icon"
        className="absolute size-8 z-10 top-2 right-12 rounded bg-white/90 hover:bg-white"
        aria-label="Basculer la visibilité"
        title={
          image.isPublic
            ? "Cliquez pour rendre cette image interne uniquement"
            : "Cliquez pour rendre cette image publique"
        }
      >
        {image.isPublic ? (
          <Eye className="h-4 w-4" />
        ) : (
          <EyeOff className="h-4 w-4" />
        )}
      </Button>
      <Button
        type="button"
        onClick={() => onRemove(image.url)}
        variant="destructive"
        size="icon"
        className="absolute size-8 z-10 top-2 right-2 rounded"
        aria-label="Supprimer l'image"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
      <Image fill className="object-cover" alt="Image" src={image.url} />
    </div>
  );
}

export default function ImageUpload({
  value,
  onChange,
  onRemove,
  folder = "pyramide/listings",
}: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const images = useMemo(() => value ?? [], [value]);

  const sensors = useSensors(useSensor(PointerSensor));

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      setUploading(true);

      try {
        const uploadPromises = acceptedFiles.map(async (file) => {
          const compatibleFile = await convertHeicToJpeg(file);

          // ✅ COMPRESS IMAGE FIRST
          const compressedFile = await imageCompression(compatibleFile, {
            maxSizeMB: 1,
            maxWidthOrHeight: 1920,
            useWebWorker: true,
          });

          const formData = new FormData();
          formData.append("file", compressedFile);
          formData.append(
            "upload_preset",
            process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!
          );
          formData.append("folder", folder);

          const response = await fetch(
            `https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/upload`,
            {
              method: "POST",
              body: formData,
            }
          );

          if (!response.ok) {
            throw new Error("Cloudinary upload failed");
          }

          const data = await response.json();
          return { url: data.secure_url, isPublic: true };
        });

        const newImages = await Promise.all(uploadPromises);
        onChange([...images, ...newImages]);
      } catch (error) {
        console.error("Upload failed", error);
        toast.error(
          "Impossible de traiter l'image. Vérifiez son format et réessayez."
        );
      } finally {
        setUploading(false);
      }
    },
    [images, onChange, folder]
  );

  const toggleVisibility = (url: string) => {
    const updated = images.map((img) =>
      img.url === url ? { ...img, isPublic: !img.isPublic } : img
    );
    onChange(updated);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = images.findIndex((img) => img.url === active.id);
      const newIndex = images.findIndex((img) => img.url === over.id);
      onChange(arrayMove(images, oldIndex, newIndex));
    }
  };

  const { getRootProps, getInputProps } = useDropzone({
    onDrop,
    onDropRejected: (rejections) => {
      const fileNames = rejections.map(({ file }) => file.name).join(", ");
      toast.error(`Format d'image non pris en charge : ${fileNames}`);
    },
    accept: {
      "image/jpeg": [".jpeg", ".jpg"],
      "image/png": [".png"],
      "image/webp": [".webp"],
      "image/heic": [".heic"],
      "image/heif": [".heif"],
    },
    multiple: true,
    disabled: uploading,
  });

  const downloadAllImages = useCallback(async () => {
    if (!images.length || downloading) {
      return;
    }

    setDownloading(true);

    try {
      const zip = new JSZip();
      const fileAdds = images.map(async (image, index) => {
        const response = await fetch(image.url);
        if (!response.ok) {
          throw new Error("Failed to download image");
        }

        const blob = await response.blob();
        const url = new URL(image.url);
        const fileNameFromUrl = url.pathname.split("/").pop();
        const extension = blob.type.split("/")[1] || "jpg";
        const fileName =
          fileNameFromUrl && fileNameFromUrl.length > 0
            ? fileNameFromUrl
            : `listing-image-${index + 1}.${extension}`;

        zip.file(fileName, blob);
      });

      await Promise.all(fileAdds);

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const downloadUrl = URL.createObjectURL(zipBlob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `listing-images-${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (error) {
      console.error("Download failed", error);
    } finally {
      setDownloading(false);
    }
  }, [downloading, images]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {images.length ? `${images.length} ${pluralize(images.length, "image")}` : "Aucune image"}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={downloadAllImages}
          disabled={!images.length || downloading}
        >
          {downloading
            ? "Preparation du ZIP..."
            : "Telecharger toutes les images"}
        </Button>
      </div>
      {/* 1. Image Previews with drag-to-reorder */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={images.map((img) => img.url)}
          strategy={rectSortingStrategy}
        >
          <div className="mb-4 flex flex-wrap gap-4">
            {images.map((image, index) => (
              <SortableImage
                key={image.url}
                image={image}
                index={index}
                onRemove={onRemove}
                onToggleVisibility={toggleVisibility}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* 2. Dropzone Area */}
      <div
        {...getRootProps()}
        className="
          border-dashed border-2 border-gray-300 rounded-lg
          p-10 hover:bg-gray-100 transition cursor-pointer
          flex flex-col justify-center items-center gap-4
        "
      >
        <input {...getInputProps()} />
        <div className="p-4 bg-muted rounded-full">
          <ImagePlus className="h-10 w-10 text-secondary" />
        </div>
        <div className="text-center">
          {uploading ? (
            <p>Chargement en cours...</p>
          ) : (
            <p className="font-semibold">Cliquez ou glissez des images ici</p>
          )}
          <p className="text-xs text-gray-500">JPG, PNG, WebP, HEIC, HEIF</p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground mt-2">
        Veuillez introduire des photos de qualité. Glissez les images pour les
        réordonner. La première image sera utilisée comme image principale.
        Cliquez sur l&apos;icône <Eye className="inline h-4 w-4" /> pour
        contrôler la visibilité de chaque image.
      </p>
    </div>
  );
}
