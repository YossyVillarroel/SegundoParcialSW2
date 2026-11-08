-- ============================================
-- SEEDERS BIBLIOTECA - Parte 2: Libros
-- ============================================

-- LIBROS (100) - Variedad de categorías
INSERT INTO libro (titulo, autor, categoria, disponible, created_at, updated_at) VALUES
-- Literatura Clásica
('Cien Años de Soledad', 'Gabriel García Márquez', 'Literatura', TRUE, NOW(), NOW()),
('Don Quijote de la Mancha', 'Miguel de Cervantes', 'Literatura', TRUE, NOW(), NOW()),
('Rayuela', 'Julio Cortázar', 'Literatura', FALSE, NOW(), NOW()),
('Pedro Páramo', 'Juan Rulfo', 'Literatura', TRUE, NOW(), NOW()),
('La Casa de los Espíritus', 'Isabel Allende', 'Literatura', FALSE, NOW(), NOW()),
('El Amor en los Tiempos del Cólera', 'Gabriel García Márquez', 'Literatura', TRUE, NOW(), NOW()),
('Ficciones', 'Jorge Luis Borges', 'Literatura', TRUE, NOW(), NOW()),
('La Ciudad y los Perros', 'Mario Vargas Llosa', 'Literatura', FALSE, NOW(), NOW()),
('El Túnel', 'Ernesto Sábato', 'Literatura', TRUE, NOW(), NOW()),
('Crónica de una Muerte Anunciada', 'Gabriel García Márquez', 'Literatura', TRUE, NOW(), NOW()),

-- Ciencia y Tecnología
('Breve Historia del Tiempo', 'Stephen Hawking', 'Ciencia', TRUE, NOW(), NOW()),
('El Origen de las Especies', 'Charles Darwin', 'Ciencia', TRUE, NOW(), NOW()),
('Cosmos', 'Carl Sagan', 'Ciencia', FALSE, NOW(), NOW()),
('El Gen Egoísta', 'Richard Dawkins', 'Ciencia', TRUE, NOW(), NOW()),
('Una Breve Historia de Casi Todo', 'Bill Bryson', 'Ciencia', TRUE, NOW(), NOW()),
('Clean Code', 'Robert C. Martin', 'Tecnología', FALSE, NOW(), NOW()),
('Design Patterns', 'Gang of Four', 'Tecnología', TRUE, NOW(), NOW()),
('The Pragmatic Programmer', 'Andrew Hunt', 'Tecnología', TRUE, NOW(), NOW()),
('Introduction to Algorithms', 'Cormen', 'Tecnología', FALSE, NOW(), NOW()),
('Artificial Intelligence', 'Stuart Russell', 'Tecnología', TRUE, NOW(), NOW()),

-- Historia
('Sapiens', 'Yuval Noah Harari', 'Historia', TRUE, NOW(), NOW()),
('Homo Deus', 'Yuval Noah Harari', 'Historia', FALSE, NOW(), NOW()),
('Historia de Bolivia', 'Herbert Klein', 'Historia', TRUE, NOW(), NOW()),
('La Guerra del Chaco', 'Roberto Querejazu', 'Historia', TRUE, NOW(), NOW()),
('El Diario del Che en Bolivia', 'Ernesto Che Guevara', 'Historia', FALSE, NOW(), NOW()),
('Guns, Germs, and Steel', 'Jared Diamond', 'Historia', TRUE, NOW(), NOW()),
('1984', 'George Orwell', 'Historia/Ficción', TRUE, NOW(), NOW()),
('El Mundo de Ayer', 'Stefan Zweig', 'Historia', FALSE, NOW(), NOW()),
('Los Señores del Horizonte', 'Fernando Díez de Medina', 'Historia', TRUE, NOW(), NOW()),
('Tiahuanaco', 'Carlos Ponce Sanjinés', 'Historia', TRUE, NOW(), NOW()),

-- Filosofía
('El Príncipe', 'Nicolás Maquiavelo', 'Filosofía', TRUE, NOW(), NOW()),
('República', 'Platón', 'Filosofía', TRUE, NOW(), NOW()),
('Así Habló Zaratustra', 'Friedrich Nietzsche', 'Filosofía', FALSE, NOW(), NOW()),
('Meditaciones', 'Marco Aurelio', 'Filosofía', TRUE, NOW(), NOW()),
('El Arte de la Guerra', 'Sun Tzu', 'Filosofía', TRUE, NOW(), NOW()),
('Crítica de la Razón Pura', 'Immanuel Kant', 'Filosofía', FALSE, NOW(), NOW()),
('El Ser y la Nada', 'Jean-Paul Sartre', 'Filosofía', TRUE, NOW(), NOW()),
('Ética a Nicómaco', 'Aristóteles', 'Filosofía', TRUE, NOW(), NOW()),
('El Banquete', 'Platón', 'Filosofía', FALSE, NOW(), NOW()),
('Discurso del Método', 'René Descartes', 'Filosofía', TRUE, NOW(), NOW()),

-- Literatura Infantil y Juvenil
('El Principito', 'Antoine de Saint-Exupéry', 'Infantil', TRUE, NOW(), NOW()),
('Harry Potter y la Piedra Filosofal', 'J.K. Rowling', 'Juvenil', FALSE, NOW(), NOW()),
('Harry Potter y la Cámara Secreta', 'J.K. Rowling', 'Juvenil', TRUE, NOW(), NOW()),
('El Hobbit', 'J.R.R. Tolkien', 'Juvenil', TRUE, NOW(), NOW()),
('Las Crónicas de Narnia', 'C.S. Lewis', 'Juvenil', FALSE, NOW(), NOW()),
('Matilda', 'Roald Dahl', 'Infantil', TRUE, NOW(), NOW()),
('Charlie y la Fábrica de Chocolate', 'Roald Dahl', 'Infantil', TRUE, NOW(), NOW()),
('El Diario de Ana Frank', 'Ana Frank', 'Juvenil', FALSE, NOW(), NOW()),
('Percy Jackson: El Ladrón del Rayo', 'Rick Riordan', 'Juvenil', TRUE, NOW(), NOW()),
('Coraline', 'Neil Gaiman', 'Juvenil', TRUE, NOW(), NOW()),

-- Poesía
('Veinte Poemas de Amor', 'Pablo Neruda', 'Poesía', TRUE, NOW(), NOW()),
('Canto General', 'Pablo Neruda', 'Poesía', TRUE, NOW(), NOW()),
('Trilce', 'César Vallejo', 'Poesía', FALSE, NOW(), NOW()),
('Residencia en la Tierra', 'Pablo Neruda', 'Poesía', TRUE, NOW(), NOW()),
('Alturas de Macchu Picchu', 'Pablo Neruda', 'Poesía', TRUE, NOW(), NOW()),

-- Economía y Negocios
('El Capital en el Siglo XXI', 'Thomas Piketty', 'Economía', FALSE, NOW(), NOW()),
('Padre Rico Padre Pobre', 'Robert Kiyosaki', 'Negocios', TRUE, NOW(), NOW()),
('Pensar Rápido, Pensar Despacio', 'Daniel Kahneman', 'Economía', TRUE, NOW(), NOW()),
('El Cisne Negro', 'Nassim Taleb', 'Economía', FALSE, NOW(), NOW()),
('Freakonomics', 'Steven Levitt', 'Economía', TRUE, NOW(), NOW()),

-- Psicología
('El Hombre en Busca de Sentido', 'Viktor Frankl', 'Psicología', TRUE, NOW(), NOW()),
('Inteligencia Emocional', 'Daniel Goleman', 'Psicología', FALSE, NOW(), NOW()),
('El Arte de Amar', 'Erich Fromm', 'Psicología', TRUE, NOW(), NOW()),
('Fluir', 'Mihaly Csikszentmihalyi', 'Psicología', TRUE, NOW(), NOW()),
('Los 7 Hábitos', 'Stephen Covey', 'Autoayuda', FALSE, NOW(), NOW()),

-- Novela Contemporánea
('La Sombra del Viento', 'Carlos Ruiz Zafón', 'Novela', TRUE, NOW(), NOW()),
('El Código Da Vinci', 'Dan Brown', 'Novela', FALSE, NOW(), NOW()),
('Los Pilares de la Tierra', 'Ken Follett', 'Novela', TRUE, NOW(), NOW()),
('El Nombre de la Rosa', 'Umberto Eco', 'Novela', TRUE, NOW(), NOW()),
('La Catedral del Mar', 'Ildefonso Falcones', 'Novela', FALSE, NOW(), NOW()),
('El Juego del Ángel', 'Carlos Ruiz Zafón', 'Novela', TRUE, NOW(), NOW()),
('Tokio Blues', 'Haruki Murakami', 'Novela', TRUE, NOW(), NOW()),
('1Q84', 'Haruki Murakami', 'Novela', FALSE, NOW(), NOW()),
('Kafka en la Orilla', 'Haruki Murakami', 'Novela', TRUE, NOW(), NOW()),
('El Perfume', 'Patrick Süskind', 'Novela', TRUE, NOW(), NOW()),

-- Literatura Boliviana
('Raza de Bronce', 'Alcides Arguedas', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('Jonás y la Ballena Rosada', 'Wolfango Montes', 'Literatura Boliviana', FALSE, NOW(), NOW()),
('Los Fundadores del Alba', 'Renato Prada', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('Tirinea', 'Jesús Urzagasti', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('La Candidatura de Rojas', 'Armando Chirveches', 'Literatura Boliviana', FALSE, NOW(), NOW()),
('En la Corte de Kublai Khan', 'Edmundo Paz Soldán', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('Matías, el Apóstol Suplente', 'Julio de la Vega', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('Los Andes no Creen en Dios', 'Adolfo Costa du Rels', 'Literatura Boliviana', FALSE, NOW(), NOW()),
('La Chaskañawi', 'Carlos Medinaceli', 'Literatura Boliviana', TRUE, NOW(), NOW()),
('Ukamau', 'Jesús Lara', 'Literatura Boliviana', TRUE, NOW(), NOW()),

-- Ciencia Ficción
('Fundación', 'Isaac Asimov', 'Ciencia Ficción', FALSE, NOW(), NOW()),
('Dune', 'Frank Herbert', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('Neuromante', 'William Gibson', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('Fahrenheit 451', 'Ray Bradbury', 'Ciencia Ficción', FALSE, NOW(), NOW()),
('Un Mundo Feliz', 'Aldous Huxley', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('La Guerra de los Mundos', 'H.G. Wells', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('Yo, Robot', 'Isaac Asimov', 'Ciencia Ficción', FALSE, NOW(), NOW()),
('El Fin de la Eternidad', 'Isaac Asimov', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('Solaris', 'Stanisław Lem', 'Ciencia Ficción', TRUE, NOW(), NOW()),
('El Juego de Ender', 'Orson Scott Card', 'Ciencia Ficción', FALSE, NOW(), NOW());
