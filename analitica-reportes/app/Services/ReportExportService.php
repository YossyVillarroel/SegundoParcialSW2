<?php
namespace App\Services;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class ReportExportService {
    public function exportXlsxBinary(array $report): string {
        $spreadsheet = new Spreadsheet();
        $spreadsheet->getProperties()
            ->setCreator('Biblioteca - MS3 Analítica y Reportes')
            ->setTitle('Reporte ' . ($report['tipoReporte'] ?? 'Analítica'));

        // Hoja 1: Resumen Ejecutivo IA
        $sheet1 = $spreadsheet->getActiveSheet();
        $sheet1->setTitle('Resumen Ejecutivo IA');
        $sheet1->fromArray([
            ['Campo', 'Valor'],
            ['ID Reporte', $report['idReporte'] ?? ''],
            ['Tipo de Reporte', $report['tipoReporte'] ?? ''],
            ['Fecha Inicio', $report['fechaInicio'] ?? ''],
            ['Fecha Fin', $report['fechaFin'] ?? ''],
            ['Fecha Generación (UTC)', $report['fechaGeneracion'] ?? ''],
            ['Generado Por', $report['creadoPor'] ?? ''],
            ['IA Generativa Usada', !empty($report['iaUsada']) ? 'Sí' : 'No (Respaldo)'],
            ['Nota IA', $report['notaIa'] ?? ''],
            ['Resumen Descriptivo', $report['resumenDescriptivo'] ?? ''],
        ]);
        $this->styleHeader($sheet1, 'A1:B1');
        $sheet1->getColumnDimension('A')->setWidth(26);
        $sheet1->getColumnDimension('B')->setWidth(90);
        $sheet1->getStyle('B10')->getAlignment()->setWrapText(true);

        // Hoja 2: Indicadores del Período
        $sheet2 = $spreadsheet->createSheet();
        $sheet2->setTitle('Indicadores del Periodo');
        $ind = $report['indicadores'] ?? [];
        $sheet2->fromArray([
            ['Indicador', 'Valor Real'],
            ['Ingresos en el período', (int) ($ind['ingresos'] ?? 0)],
            ['Egresos en el período', (int) ($ind['egresos'] ?? 0)],
            ['Ocupación actual (visitas abiertas)', (int) ($ind['ocupacionActual'] ?? 0)],
            ['Visitas cerradas en el período', (int) ($ind['visitasCerradas'] ?? 0)],
            ['Permanencia promedio (minutos)', (float) ($ind['permanenciaPromedioMinutos'] ?? 0)],
            ['Estado K-Means', (string) ($ind['patronesEstado'] ?? 'no_disponible')],
            ['Clusters K-Means detectados', (int) ($ind['patronesClusters'] ?? 0)],
        ]);
        $this->styleHeader($sheet2, 'A1:B1');
        $sheet2->getColumnDimension('A')->setWidth(38);
        $sheet2->getColumnDimension('B')->setWidth(22);

        // Hoja 3: Patrones K-Means
        $sheet3 = $spreadsheet->createSheet();
        $sheet3->setTitle('Patrones K-Means');
        $patrones = is_array($report['patrones'] ?? null) ? $report['patrones'] : [];
        $rows = [
            ['Estado', (string) ($patrones['estado'] ?? 'no_disponible'), '', '', ''],
            ['Visitas válidas', (int) ($patrones['visitas_validas'] ?? 0), 'K', $patrones['k'] ?? 'N/A', 'Silhouette: ' . ($patrones['silhouette'] ?? 'N/A')],
            ['', '', '', '', ''],
            ['Grupo', 'Cantidad Visitas', 'Días Frecuentes', 'Horarios Frecuentes', 'Duración Mediana (min)'],
        ];
        foreach ($patrones['grupos'] ?? [] as $grupo) {
            $dias = implode(', ', array_map(
                fn ($d) => ($d['dia'] ?? '') . ' (' . ($d['cantidad'] ?? 0) . ')',
                $grupo['dias_frecuentes'] ?? []
            ));
            $horarios = implode(', ', array_map(
                fn ($h) => ($h['franja'] ?? '') . ' (' . ($h['cantidad'] ?? 0) . ')',
                $grupo['horarios_frecuentes'] ?? []
            ));
            $rows[] = [
                'Grupo ' . ($grupo['grupo'] ?? ''),
                (int) ($grupo['cantidad'] ?? 0),
                $dias,
                $horarios,
                (float) ($grupo['duracion_mediana_minutos'] ?? 0),
            ];
        }
        $sheet3->fromArray($rows);
        $this->styleHeader($sheet3, 'A4:E4');
        foreach (['A' => 14, 'B' => 18, 'C' => 34, 'D' => 34, 'E' => 24] as $col => $width) {
            $sheet3->getColumnDimension($col)->setWidth($width);
        }

        $spreadsheet->setActiveSheetIndex(0);

        $tmpFile = tempnam(sys_get_temp_dir(), 'biblio_xlsx_');
        if ($tmpFile === false) {
            throw new \RuntimeException('No se pudo crear archivo temporal para Excel.');
        }

        try {
            $writer = new Xlsx($spreadsheet);
            $writer->save($tmpFile);
            $binary = file_get_contents($tmpFile);
            if ($binary === false) {
                throw new \RuntimeException('No se pudo leer el archivo Excel generado.');
            }
            return $binary;
        } finally {
            @unlink($tmpFile);
            $spreadsheet->disconnectWorksheets();
        }
    }

    public function exportCsvString(array $report): string {
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            throw new \RuntimeException('No se pudo inicializar buffer CSV.');
        }

        // BOM UTF-8 para abrir tildes correctamente en Excel.
        fwrite($handle, "\xEF\xBB\xBF");

        fputcsv($handle, ['Seccion', 'Campo', 'Valor']);
        fputcsv($handle, ['Metadatos', 'ID Reporte', $report['idReporte'] ?? '']);
        fputcsv($handle, ['Metadatos', 'Tipo', $report['tipoReporte'] ?? '']);
        fputcsv($handle, ['Metadatos', 'Fecha Inicio', $report['fechaInicio'] ?? '']);
        fputcsv($handle, ['Metadatos', 'Fecha Fin', $report['fechaFin'] ?? '']);
        fputcsv($handle, ['Metadatos', 'Fecha Generacion', $report['fechaGeneracion'] ?? '']);
        fputcsv($handle, ['Resumen IA', 'IA Usada', !empty($report['iaUsada']) ? 'Si' : 'No']);
        fputcsv($handle, ['Resumen IA', 'Resumen Descriptivo', $report['resumenDescriptivo'] ?? '']);

        foreach (($report['indicadores'] ?? []) as $k => $v) {
            fputcsv($handle, ['Indicadores', (string) $k, is_scalar($v) ? (string) $v : json_encode($v)]);
        }

        $patrones = is_array($report['patrones'] ?? null) ? $report['patrones'] : [];
        foreach ($patrones['grupos'] ?? [] as $grupo) {
            fputcsv($handle, [
                'Patrones K-Means',
                'Grupo ' . ($grupo['grupo'] ?? ''),
                sprintf(
                    '%d visitas | mediana %s min',
                    (int) ($grupo['cantidad'] ?? 0),
                    (string) ($grupo['duracion_mediana_minutos'] ?? 0)
                ),
            ]);
        }

        rewind($handle);
        $csv = stream_get_contents($handle) ?: '';
        fclose($handle);
        return $csv;
    }

    private function styleHeader($sheet, string $range): void {
        $sheet->getStyle($range)->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => 'FFFFFF']],
            'fill' => [
                'fillType' => Fill::FILL_SOLID,
                'startColor' => ['rgb' => '126F70'],
            ],
        ]);
    }
}
